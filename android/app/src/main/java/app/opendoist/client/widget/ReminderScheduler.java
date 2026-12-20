package app.opendoist.client.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Sets an alarm for every reminder of an open task due in the coming week, and an
 * hourly background refresh that brings in reminders added on other devices. Works
 * like the official OpenTodo Android app: no push service, the phone keeps time.
 */
public final class ReminderScheduler {
    static final long WINDOW_MS = 7L * 24 * 3600_000;

    private ReminderScheduler() {}

    /** Brings the alarms in line with the stored reminders and tasks. */
    public static synchronized void reschedule(Context c) {
        Context app = c.getApplicationContext();
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Set<String> before = WidgetStore.scheduled(app);
        Set<String> now = new HashSet<>();
        boolean signedIn = WidgetStore.token(app) != null;

        if (signedIn) {
            Map<String, JSONObject> tasks = WidgetStore.taskObjects(app);
            Set<String> pending = WidgetStore.pending(app);
            long t0 = System.currentTimeMillis();
            Set<String> manual = new HashSet<>();
            try {
                JSONArray rs = new JSONArray(WidgetStore.remindersJson(app));
                for (int i = 0; i < rs.length(); i++) {
                    JSONObject r = rs.getJSONObject(i);
                    String id = r.optString("id");
                    String kind = r.optString("kind", "absolute");
                    if (r.optLong("deleted_at", 0) > 0 || r.optLong("dismissed_at", 0) > 0) continue;
                    if ("arrive".equals(kind) || "leave".equals(kind)) continue;
                    JSONObject task = tasks.get(r.optString("task_id"));
                    if (task == null || task.optLong("completed_at", 0) > 0 || task.optLong("deleted_at", 0) > 0) continue;
                    if (pending.contains(task.optString("id"))) continue;
                    long when = fireAt(r, task);
                    if (when <= t0 || when > t0 + WINDOW_MS) {
                        keepPending(before, now, id, when, t0);
                        continue;
                    }
                    set(am, when, fireIntent(app, id, task.optString("id"), task.optString("title"), when, false));
                    now.add(id);
                    manual.add(task.optString("id") + "@" + when / 60_000);
                }
            } catch (org.json.JSONException error) {
                android.util.Log.w("OpenDoist", "Invalid reminder data", error);
            }
            int minutes = WidgetStore.autoMinutes(app);
            if (minutes >= 0) {
                for (JSONObject task : tasks.values()) {
                    String taskId = task.optString("id");
                    if (pending.contains(taskId)) continue;
                    long when = automaticTime(task, minutes);
                    String id = "auto:" + taskId;
                    if (when <= t0 || when > t0 + WINDOW_MS) {
                        keepPending(before, now, id, when, t0);
                        continue;
                    }
                    if (manual.contains(taskId + "@" + when / 60_000)) continue;
                    set(am, when, fireIntent(app, id, taskId, task.optString("title"), when, false));
                    now.add(id);
                }
            }
        }

        // Alarms of reminders that went away (deleted, dismissed, task done, signed out).
        for (String id : before) {
            if (!now.contains(id)) am.cancel(fireIntent(app, id, null, null, 0, false));
        }
        WidgetStore.setScheduled(app, now);

        // The hourly refresh runs while someone is signed in.
        PendingIntent sync = PendingIntent.getBroadcast(app, 1, new Intent(app, ReminderReceiver.class).setAction(ReminderReceiver.ACTION_SYNC),
                PendingIntent.FLAG_UPDATE_CURRENT | TaskWidgetProvider.immutableFlag());
        if (signedIn) {
            am.setInexactRepeating(AlarmManager.RTC, System.currentTimeMillis() + AlarmManager.INTERVAL_HOUR, AlarmManager.INTERVAL_HOUR, sync);
        } else {
            am.cancel(sync);
        }
    }

    // An inexact alarm can still be waiting for delivery when a refresh runs.
    private static void keepPending(Set<String> before, Set<String> now, String id, long when, long clock) {
        if (before.contains(id) && when <= clock && clock - when < AlarmManager.INTERVAL_HOUR) now.add(id);
    }

    /** Snooze: the same reminder again in ten minutes. */
    static void snooze(Context c, String reminderId, String taskId, String title) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long when = System.currentTimeMillis() + 10 * 60_000;
        set(am, when, fireIntent(c, reminderId, taskId, title, when, true));
    }

    /** One PendingIntent per reminder (and one more for its snooze), told apart by their data URI. */
    static PendingIntent fireIntent(Context c, String reminderId, String taskId, String title, long when, boolean snoozed) {
        Intent i = new Intent(c, ReminderReceiver.class)
                .setAction(ReminderReceiver.ACTION_FIRE)
                .setData(Uri.parse("opendoist-reminder://" + (snoozed ? "snooze/" : "fire/") + reminderId));
        i.putExtra(ReminderReceiver.EXTRA_REMINDER, reminderId);
        if (taskId != null) i.putExtra(TaskWidgetProvider.EXTRA_TASK, taskId);
        if (title != null) i.putExtra(ReminderReceiver.EXTRA_TITLE, title);
        i.putExtra(ReminderReceiver.EXTRA_WHEN, when);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | TaskWidgetProvider.immutableFlag());
    }

    /** Exact when Android allows it (otherwise it may come a few minutes late), and also in Doze. */
    private static void set(AlarmManager am, long when, PendingIntent pi) {
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) {
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
                return;
            } catch (SecurityException denied) {
                // Exact alarm permission may change between checking and scheduling.
                android.util.Log.w("OpenDoist", "Using an inexact reminder", denied);
            }
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
    }

    /**
     * When a reminder fires, worked out on the phone as the server does: a relative
     * reminder from the task's due time (09:00 for a date without a time), a deadline
     * reminder from 09:00 on the deadline, an exact one at its fire_at.
     */
    static long fireAt(JSONObject r, JSONObject task) {
        String kind = r.optString("kind", "absolute");
        long offset = r.isNull("offset_minutes") ? 0 : r.optLong("offset_minutes", 0) * 60_000;
        if ("relative".equals(kind)) {
            JSONObject due = task.optJSONObject("due");
            if (due != null && due.has("date")) {
                long base = at(due.optString("date"), due.has("time") ? due.optString("time") : null);
                if (base > 0) return base + offset;
            }
        } else if ("deadline".equals(kind) && !task.isNull("deadline")) {
            long base = at(task.optString("deadline"), null);
            if (base > 0) return base + offset;
        }
        return r.isNull("fire_at") ? 0 : r.optLong("fire_at", 0);
    }

    static long automaticTime(JSONObject task, int minutes) {
        if (minutes < 0 || task.optLong("completed_at") > 0 || task.optLong("deleted_at") > 0
                || task.optBoolean("skipped")) return 0;
        JSONObject due = task.optJSONObject("due");
        if (due == null || due.isNull("time") || due.optString("time").isEmpty()) return 0;
        return at(due.optString("date"), due.optString("time")) - minutes * 60_000L;
    }

    private static long at(String date, String time) {
        try {
            Calendar c = Calendar.getInstance();
            c.setTime(new SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(date));
            String[] hm = (time != null && !time.isEmpty() ? time : "09:00").split(":");
            c.set(Calendar.HOUR_OF_DAY, Integer.parseInt(hm[0]));
            c.set(Calendar.MINUTE, Integer.parseInt(hm[1]));
            c.set(Calendar.SECOND, 0);
            c.set(Calendar.MILLISECOND, 0);
            return c.getTimeInMillis();
        } catch (ParseException | RuntimeException e) {
            return 0;
        }
    }
}
