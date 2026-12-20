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

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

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

    private static final String CHANNEL = "reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context app = context.getApplicationContext();
        String action = intent.getAction();
        if (action == null) return;
        final String reminderId = intent.getStringExtra(EXTRA_REMINDER);
        final String taskId = intent.getStringExtra(TaskWidgetProvider.EXTRA_TASK);
        final String title = intent.getStringExtra(EXTRA_TITLE);

        switch (action) {
            case ACTION_FIRE:
                if (reminderId == null || taskId == null) return;
                long when = intent.getLongExtra(EXTRA_WHEN, System.currentTimeMillis());
                if (reminderId.startsWith("auto:")) {
                    JSONObject task = WidgetStore.taskObjects(app).get(taskId);
                    if (task == null || WidgetStore.pending(app).contains(taskId)) return;
                    long expected = ReminderScheduler.automaticTime(task, WidgetStore.autoMinutes(app));
                    boolean snoozed = intent.getData() != null && "snooze".equals(intent.getData().getHost());
                    if (expected <= 0 || (snoozed ? expected > when : expected != when)) return;
                }
                show(app, reminderId, taskId, title, when);
                break;
            case ACTION_DONE:
                cancel(app, reminderId);
                // The same path as the widget's checkbox: shown done at once, sent now
                // or with the next refresh, and adopted by the app if still pending.
                if (taskId != null) background(app, () -> WidgetApi.completeNow(app, taskId));
                break;
            case ACTION_COMPLETE:
                if (taskId != null) background(app, () -> WidgetApi.completeNow(app, taskId));
                break;
            case ACTION_SNOOZE:
                cancel(app, reminderId);
                ReminderScheduler.snooze(app, reminderId, taskId, title);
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

    private static PendingIntent action(Context c, String action, String reminderId, String taskId, String title, int code) {
        Intent i = new Intent(c, ReminderReceiver.class)
                .setAction(action)
                .setData(Uri.parse("opendoist-reminder://" + action + "/" + reminderId));
        i.putExtra(EXTRA_REMINDER, reminderId);
        i.putExtra(TaskWidgetProvider.EXTRA_TASK, taskId);
        i.putExtra(EXTRA_TITLE, title);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | TaskWidgetProvider.immutableFlag());
    }

    private static void show(Context c, String reminderId, String taskId, String title, long when) {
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
            b.addAction(0, c.getString(R.string.reminder_done), action(c, ACTION_DONE, reminderId, taskId, title, 1));
        }
        b.addAction(0, c.getString(R.string.reminder_snooze), action(c, ACTION_SNOOZE, reminderId, taskId, title, 2))
                .addAction(0, c.getString(R.string.reminder_dismiss), action(c, ACTION_DISMISS, reminderId, taskId, title, 3));
        try {
            NotificationManagerCompat.from(c).notify(notificationId(reminderId), b.build());
        } catch (SecurityException ignored) {
            // notifications not allowed (Android 13+ without the permission)
        }
    }
}
