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
import java.util.TimeZone;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Sets an alarm for every reminder of an open task due in the coming week, and an
 * hourly background refresh that brings in reminders added on other devices. Works
 * like the official OpenTodo Android app: no push service, the phone keeps time.
 * A reminder whose alarm was lost (phone off, app update, clock change) is shown late,
 * as on the desktop, if this phone had set it and its time is not long past.
 */
public final class ReminderScheduler {
    static final long WINDOW_MS = 7L * 24 * 3600_000;
    /** How late a reminder is still shown (LATE_LIMIT in src-tauri/core/src/reminders.rs). */
    static final long LATE_LIMIT = 6L * 3600_000;

    /** Added to the clock: tests move it, as time passes while the phone is off. */
    static volatile long skew;

    private ReminderScheduler() {}

    static long clock() {
        return System.currentTimeMillis() + skew;
    }

    /** Brings the alarms in line with the stored reminders and tasks. */
    public static synchronized void reschedule(Context c) {
        Context app = c.getApplicationContext();
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Set<String> before = WidgetStore.scheduled(app);
        Set<String> now = new HashSet<>();
        boolean signedIn = WidgetStore.token(app) != null;
        if (!WidgetStore.signedIn(app)) ReminderLedger.clear(app);

        if (signedIn) {
            Map<String, JSONObject> tasks = WidgetStore.taskObjects(app);
            Set<String> pending = WidgetStore.pending(app);
            long t0 = clock();
            JSONObject armed = ReminderLedger.armed(app);
            JSONObject arming = new JSONObject();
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
                    String taskId = task.optString("id");
                    String key = fireKey(r, task);
                    Intent fire = fireFor(app, id, taskId, task.optString("title"), when, false, null, key);
                    if (when <= t0) {
                        if (missed(armed, id, key, when, t0)) {
                            ReminderReceiver.deliver(app, fire);
                            manual.add(taskId + "@" + when / 60_000);
                        } else if (!armed.has(id)) {
                            keepPending(before, now, id, when, t0);
                        }
                        continue;
                    }
                    if (when > t0 + WINDOW_MS) continue;
                    manual.add(taskId + "@" + when / 60_000);
                    // Already shown: the clock or the time zone went back.
                    if (ReminderLedger.wasShown(app, id, key)) continue;
                    set(am, when, broadcast(app, fire));
                    arming.put(id, key);
                    now.add(id);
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
                    if (when > t0 + WINDOW_MS || manual.contains(taskId + "@" + when / 60_000)) continue;
                    String key = automaticKey(task, minutes);
                    Intent fire = fireFor(app, id, taskId, task.optString("title"), when, false, null, key);
                    if (when <= t0) {
                        if (missed(armed, id, key, when, t0)) ReminderReceiver.deliver(app, fire);
                        else if (!armed.has(id)) keepPending(before, now, id, when, t0);
                        continue;
                    }
                    if (ReminderLedger.wasShown(app, id, key)) continue;
                    set(am, when, broadcast(app, fire));
                    try {
                        arming.put(id, key);
                    } catch (org.json.JSONException ignored) {
                    }
                    now.add(id);
                }
            }
            ReminderLedger.setArmed(app, arming);

            // Snoozes are kept apart: an ordinary run never cancels them, a restart does.
            for (ReminderLedger.Snooze s : ReminderLedger.snoozes(app)) {
                Intent fire = fireFor(app, s.reminderId, s.taskId, s.title, s.when, true, s.occurrence, snoozeKey(s.when));
                if (s.when > t0) {
                    set(am, s.when, broadcast(app, fire));
                } else {
                    if (t0 - s.when <= LATE_LIMIT) ReminderReceiver.deliver(app, fire);
                    ReminderLedger.unsnooze(app, s.reminderId, s.when);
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
            am.setInexactRepeating(AlarmManager.RTC, clock() + AlarmManager.INTERVAL_HOUR, AlarmManager.INTERVAL_HOUR, sync);
        } else {
            am.cancel(sync);
        }
    }

    // This phone set an alarm for exactly this time, and it is not too late to make up for it.
    private static boolean missed(JSONObject armed, String id, String key, long when, long clock) {
        return when > 0 && clock - when <= LATE_LIMIT && key.equals(armed.optString(id));
    }

    // An alarm set by an earlier version of the app, which recorded no time, can still be
    // waiting for delivery when a refresh runs.
    private static void keepPending(Set<String> before, Set<String> now, String id, long when, long clock) {
        if (before.contains(id) && when <= clock && clock - when < AlarmManager.INTERVAL_HOUR) now.add(id);
    }

    /** Snooze: the same reminder again in ten minutes. */
    static synchronized void snooze(Context c, String reminderId, String taskId, String title, String occurrence) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null || reminderId == null) return;
        long when = clock() + 10 * 60_000;
        String key = snoozeKey(when);
        ReminderLedger.snooze(c, new ReminderLedger.Snooze(reminderId, taskId, title, occurrence, when), key);
        set(am, when, broadcast(c, fireFor(c, reminderId, taskId, title, when, true, occurrence, key)));
    }

    /** One PendingIntent per reminder (and one more for its snooze), told apart by their data URI. */
    static PendingIntent fireIntent(Context c, String reminderId, String taskId, String title, long when, boolean snoozed) {
        return broadcast(c, fireFor(c, reminderId, taskId, title, when, snoozed, null, null));
    }

    private static PendingIntent broadcast(Context c, Intent i) {
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | TaskWidgetProvider.immutableFlag());
    }

    /** What an alarm delivers; a missed reminder is delivered with the same. */
    private static Intent fireFor(Context c, String reminderId, String taskId, String title, long when, boolean snoozed,
            String occurrence, String key) {
        Intent i = new Intent(c, ReminderReceiver.class)
                .setAction(ReminderReceiver.ACTION_FIRE)
                .setData(Uri.parse("opendoist-reminder://" + (snoozed ? "snooze/" : "fire/") + reminderId));
        i.putExtra(ReminderReceiver.EXTRA_REMINDER, reminderId);
        if (taskId != null) i.putExtra(TaskWidgetProvider.EXTRA_TASK, taskId);
        if (title != null) i.putExtra(ReminderReceiver.EXTRA_TITLE, title);
        i.putExtra(ReminderReceiver.EXTRA_WHEN, when);
        if (occurrence != null) i.putExtra(ReminderReceiver.EXTRA_OCCURRENCE, occurrence);
        if (key != null) i.putExtra(ReminderReceiver.EXTRA_KEY, key);
        return i;
    }

    // Which time a reminder is for, in words that stay the same when the phone changes its
    // time zone: a task due at 15:00 is still the same reminder there.
    private static String fireKey(JSONObject r, JSONObject task) {
        String kind = r.optString("kind", "absolute");
        String offset = r.optString("offset_minutes");
        if ("relative".equals(kind)) return "due " + dueKey(task) + " " + offset;
        if ("deadline".equals(kind)) return "deadline " + task.optString("deadline") + " " + offset;
        return "at " + r.optString("fire_at");
    }

    private static String automaticKey(JSONObject task, int minutes) {
        return "auto " + dueKey(task) + " " + minutes;
    }

    private static String dueKey(JSONObject task) {
        JSONObject due = task.optJSONObject("due");
        return due == null ? "" : due.optString("date") + " " + due.optString("time") + " " + due.optString("tz");
    }

    private static String snoozeKey(long when) {
        return "snooze " + when;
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
                long base = at(due.optString("date"), due.optString("time"), due.optString("tz"));
                if (base > 0) return base + offset;
            }
            return 0;
        } else if ("deadline".equals(kind)) {
            if (task.isNull("deadline")) return 0;
            long base = at(task.optString("deadline"), null, null);
            return base > 0 ? base + offset : 0;
        }
        return r.isNull("fire_at") ? 0 : r.optLong("fire_at", 0);
    }

    static long automaticTime(JSONObject task, int minutes) {
        if (minutes < 0 || task.optLong("completed_at") > 0 || task.optLong("deleted_at") > 0
                || task.optBoolean("skipped")) return 0;
        JSONObject due = task.optJSONObject("due");
        if (due == null || due.isNull("time") || due.optString("time").isEmpty()) return 0;
        return at(due.optString("date"), due.optString("time"), due.optString("tz")) - minutes * 60_000L;
    }

    private static long at(String date, String time, String zone) {
        try {
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
            if (zone != null && !zone.isEmpty()) fmt.setTimeZone(TimeZone.getTimeZone(zone));
            return fmt.parse(date + " " + (time == null || time.isEmpty() ? "09:00" : time)).getTime();
        } catch (ParseException | RuntimeException e) {
            return 0;
        }
    }
}
