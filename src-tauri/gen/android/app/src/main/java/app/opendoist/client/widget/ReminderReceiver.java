package app.opendoist.client.widget;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Map;

import app.opendoist.client.MainActivity;
import app.opendoist.client.R;

/**
 * Shows a reminder as a notification (Done, Snooze 10 min, Dismiss), handles those
 * buttons, runs the hourly refresh, and sets the alarms again after a restart.
 */
public class ReminderReceiver extends BroadcastReceiver {
    static final String ACTION_FIRE = "app.opendoist.client.reminder.FIRE";
    static final String ACTION_DONE = "app.opendoist.client.reminder.DONE";
    static final String ACTION_SNOOZE = "app.opendoist.client.reminder.SNOOZE";
    static final String ACTION_DISMISS = "app.opendoist.client.reminder.DISMISS";
    static final String ACTION_SYNC = "app.opendoist.client.reminder.SYNC";
    /** A checkbox on the widget: complete the task (and its open sub-tasks) in the background. */
    static final String ACTION_COMPLETE = "app.opendoist.client.widget.COMPLETE";

    static final String EXTRA_REMINDER = "ot_reminder_id";
    static final String EXTRA_TITLE = "ot_title";
    static final String EXTRA_WHEN = "ot_when";
    /** The repeating task's date the notification showed (WidgetStore.occurrenceOf). */
    static final String EXTRA_OCCURRENCE = "ot_occurrence";
    /** Which time this delivery is for, so that it happens once (ReminderLedger). */
    static final String EXTRA_KEY = "ot_key";

    private static final String CHANNEL = "reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context app = context.getApplicationContext();
        String action = intent.getAction();
        if (action == null) return;
        final String reminderId = intent.getStringExtra(EXTRA_REMINDER);
        String taskId = intent.getStringExtra(TaskWidgetProvider.EXTRA_TASK);
        final String occurrence = intent.getStringExtra(EXTRA_OCCURRENCE);
        final String title = intent.getStringExtra(EXTRA_TITLE);

        switch (action) {
            case ACTION_FIRE:
                deliver(app, intent);
                break;
            case ACTION_DONE: {
                cancel(app, reminderId);
                // The same path as the widget's checkbox: shown done at once, sent now
                // or with the next refresh, and adopted by the app if still pending.
                final String done = taskId;
                if (done != null) background(app, () -> WidgetApi.completeFromNotification(app, done, occurrence));
                break;
            }
            case ACTION_COMPLETE: {
                final String checked = taskId;
                if (checked != null) background(app, () -> WidgetApi.completeNow(app, checked));
                break;
            }
            case ACTION_SNOOZE:
                cancel(app, reminderId);
                ReminderScheduler.snooze(app, reminderId, taskId, title, occurrence);
                break;
            case ACTION_DISMISS:
                cancel(app, reminderId);
                if (reminderId == null || reminderId.startsWith("auto:") || reminderId.startsWith("tmp:")) break;
                background(app, () -> {
                    try {
                        WidgetApi.dismissReminder(app, reminderId);
                    } catch (Exception ignored) {
                    }
                });
                break;
            case ACTION_SYNC:
                background(app, () -> {
                    WidgetApi.refresh(app); // reschedules the reminders too
                    TaskWidgetProvider.updateAll(app);
                });
                break;
            default:
                // BOOT_COMPLETED, an app update or a clock change: alarms must be set again.
                ReminderScheduler.reschedule(app);
        }
    }

    /**
     * Shows a reminder that is due, whether its alarm came or it was missed: only while it
     * is still wanted, not too late, and once for each time.
     */
    static void deliver(Context app, Intent intent) {
        String reminderId = intent.getStringExtra(EXTRA_REMINDER);
        String taskId = intent.getStringExtra(TaskWidgetProvider.EXTRA_TASK);
        if (reminderId == null || taskId == null) return;
        String occurrence = intent.getStringExtra(EXTRA_OCCURRENCE);
        boolean timed = intent.hasExtra(EXTRA_WHEN);
        long when = intent.getLongExtra(EXTRA_WHEN, ReminderScheduler.clock());
        boolean snoozed = intent.getData() != null && "snooze".equals(intent.getData().getHost());
        if (snoozed) ReminderLedger.unsnooze(app, reminderId, when);
        if (reminderId.startsWith("auto:")) {
            JSONObject task = WidgetStore.taskObjects(app).get(taskId);
            if (task == null || WidgetStore.pending(app).contains(taskId)) return;
            long expected = ReminderScheduler.automaticTime(task, WidgetStore.autoMinutes(app));
            if (expected <= 0 || (snoozed ? expected > when : expected != when)) return;
        } else {
            taskId = wantedTask(app, reminderId, taskId);
            if (taskId == null) return;
        }
        String current = WidgetStore.occurrenceOf(WidgetStore.taskObjects(app).get(taskId));
        // Snoozed, and the repeating task has moved on to another date meanwhile.
        if (occurrence != null && !occurrence.isEmpty() && !current.isEmpty() && !occurrence.equals(current)) return;
        if (timed) {
            if (ReminderScheduler.clock() - when > ReminderScheduler.LATE_LIMIT) return;
            String key = intent.getStringExtra(EXTRA_KEY);
            if (!ReminderLedger.claim(app, reminderId, key != null ? key : "at " + when, when)) return;
        }
        show(app, reminderId, taskId, intent.getStringExtra(EXTRA_TITLE), when, current);
    }

    /**
     * The task a manual reminder still belongs to, or null when it is no longer wanted:
     * signed out, the reminder deleted or dismissed, its task gone or completed. A snooze
     * alarm is not removed by rescheduling, so this is asked when it fires. In doubt
     * (a local "tmp:" id the server has since replaced) the reminder is shown.
     */
    private static String wantedTask(Context c, String reminderId, String taskId) {
        if (!WidgetStore.signedIn(c)) return null;
        JSONObject reminder = null;
        boolean taskHasReminders = false;
        try {
            JSONArray all = new JSONArray(WidgetStore.remindersJson(c));
            for (int i = 0; i < all.length(); i++) {
                JSONObject r = all.getJSONObject(i);
                boolean live = r.optLong("deleted_at", 0) <= 0 && r.optLong("dismissed_at", 0) <= 0;
                if (reminderId.equals(r.optString("id"))) {
                    if (!live) return null;
                    reminder = r;
                } else if (live && taskId.equals(r.optString("task_id"))) {
                    taskHasReminders = true;
                }
            }
        } catch (JSONException error) {
            return taskId;
        }
        Map<String, JSONObject> tasks = WidgetStore.taskObjects(c);
        boolean replaced = reminder == null && reminderId.startsWith("tmp:");
        if (reminder == null && !replaced) return null;
        String id = reminder == null ? taskId : reminder.optString("task_id", taskId);
        JSONObject task = tasks.get(id);
        if (WidgetStore.pending(c).contains(id)) return null;
        // A local task and its reminder got server ids: nothing here says which they are now.
        if (task == null) return replaced && id.startsWith("tmp:") ? id : null;
        if (task.optLong("completed_at", 0) > 0 || task.optLong("deleted_at", 0) > 0) return null;
        // The local reminder is gone: replaced by a server one, unless the task has none left.
        return replaced && !taskHasReminders ? null : id;
    }

    private void background(Context app, Runnable work) {
        final PendingResult result = goAsync();
        new Thread(() -> {
            try {
                work.run();
            } finally {
                result.finish();
            }
        }, "opendoist-reminder").start();
    }

    static int notificationId(String reminderId) {
        return reminderId == null ? 0 : reminderId.hashCode();
    }

    private static void cancel(Context c, String reminderId) {
        NotificationManagerCompat.from(c).cancel(notificationId(reminderId));
    }

    private static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, c.getString(R.string.reminder_channel), NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(c.getString(R.string.reminder_channel_description));
        nm.createNotificationChannel(ch);
    }

    private static PendingIntent action(Context c, String action, String reminderId, String taskId, String title, String occurrence, int code) {
        Intent i = new Intent(c, ReminderReceiver.class)
                .setAction(action)
                .setData(Uri.parse("opendoist-reminder://" + action + "/" + reminderId));
        i.putExtra(EXTRA_REMINDER, reminderId);
        i.putExtra(TaskWidgetProvider.EXTRA_TASK, taskId);
        i.putExtra(EXTRA_TITLE, title);
        i.putExtra(EXTRA_OCCURRENCE, occurrence);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | TaskWidgetProvider.immutableFlag());
    }

    private static void show(Context c, String reminderId, String taskId, String title, long when, String occurrence) {
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return;
        ensureChannel(c);

        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra(TaskWidgetProvider.EXTRA_ACTION, TaskWidgetProvider.OPEN_TASK);
        open.putExtra(TaskWidgetProvider.EXTRA_TASK, taskId);
        open.setData(Uri.parse("opendoist-reminder://open/" + reminderId));
        PendingIntent content = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | TaskWidgetProvider.immutableFlag());

        String time = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(when));
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_opendoist)
                .setColor(c.getResources().getColor(R.color.widget_accent))
                .setContentTitle(title != null ? title : c.getString(R.string.reminder_title))
                .setContentText(c.getString(R.string.reminder_text, time))
                .setWhen(when)
                .setShowWhen(true)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(content);
        // A local task has no server endpoint yet.
        if (!taskId.startsWith("tmp:")) {
            b.addAction(0, c.getString(R.string.reminder_done), action(c, ACTION_DONE, reminderId, taskId, title, occurrence, 1));
        }
        b.addAction(0, c.getString(R.string.reminder_snooze), action(c, ACTION_SNOOZE, reminderId, taskId, title, occurrence, 2))
                .addAction(0, c.getString(R.string.reminder_dismiss), action(c, ACTION_DISMISS, reminderId, taskId, title, occurrence, 3));
        try {
            NotificationManagerCompat.from(c).notify(notificationId(reminderId), b.build());
        } catch (SecurityException ignored) {
            // notifications not allowed (Android 13+ without the permission)
        }
    }
}
