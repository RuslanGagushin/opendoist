package app.opendoist.client.widget;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/**
 * What this phone has done about reminders, so that one missed while it was off is shown
 * once and no reminder comes twice:
 *  - armed: the reminders an alarm was set for, only these can be caught up,
 *  - shown: what was already delivered, by reminder and time,
 *  - snoozed: the snooze alarms, which Android forgets on a restart like any other.
 * A time is named by a "key" that a time zone change does not alter (see ReminderScheduler).
 */
final class ReminderLedger {
    private static final String PREFS = "opendoist_reminders";
    private static final String K_ARMED = "armed";
    private static final String K_SHOWN = "shown";
    private static final String K_SNOOZED = "snoozed";
    /** Marks outlive the six hours of catching up, for clock and time zone changes. */
    static final long KEEP_SHOWN_MS = 48 * 3600_000L;

    private ReminderLedger() {}

    static final class Snooze {
        final String reminderId, taskId, title, occurrence;
        final long when;

        Snooze(String reminderId, String taskId, String title, String occurrence, long when) {
            this.reminderId = reminderId;
            this.taskId = taskId;
            this.title = title;
            this.occurrence = occurrence;
            this.when = when;
        }
    }

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject read(Context c, String name) {
        try {
            return new JSONObject(prefs(c).getString(name, "{}"));
        } catch (JSONException error) {
            return new JSONObject();
        }
    }

    private static void write(Context c, String name, JSONObject value) {
        prefs(c).edit().putString(name, value.toString()).apply();
    }

    /** The reminders with an alarm: id to key. */
    static synchronized JSONObject armed(Context c) {
        return read(c, K_ARMED);
    }

    static synchronized void setArmed(Context c, JSONObject armed) {
        write(c, K_ARMED, armed);
    }

    static synchronized boolean wasShown(Context c, String reminderId, String key) {
        return read(c, K_SHOWN).has(reminderId + "\n" + key);
    }

    /** Marks the reminder as delivered. False when it already was: then it must not be shown. */
    static synchronized boolean claim(Context c, String reminderId, String key, long when) {
        JSONObject shown = read(c, K_SHOWN);
        String mark = reminderId + "\n" + key;
        if (shown.has(mark)) return false;
        long oldest = ReminderScheduler.clock() - KEEP_SHOWN_MS;
        for (String old : names(shown)) {
            if (shown.optLong(old) < oldest) shown.remove(old);
        }
        try {
            shown.put(mark, when);
        } catch (JSONException ignored) {
        }
        write(c, K_SHOWN, shown);
        return true;
    }

    static synchronized void snooze(Context c, Snooze s, String key) {
        try {
            JSONObject all = read(c, K_SNOOZED);
            all.put(s.reminderId, new JSONObject().put("task", s.taskId).put("title", s.title)
                    .put("occurrence", s.occurrence).put("when", s.when));
            write(c, K_SNOOZED, all);
        } catch (JSONException ignored) {
        }
        // A new snooze is a new delivery, even for a time used before.
        JSONObject shown = read(c, K_SHOWN);
        if (shown.remove(s.reminderId + "\n" + key) != null) write(c, K_SHOWN, shown);
    }

    static synchronized List<Snooze> snoozes(Context c) {
        List<Snooze> out = new ArrayList<>();
        JSONObject all = read(c, K_SNOOZED);
        for (String id : names(all)) {
            JSONObject s = all.optJSONObject(id);
            if (s == null) continue;
            out.add(new Snooze(id, text(s, "task"), text(s, "title"), text(s, "occurrence"), s.optLong("when")));
        }
        return out;
    }

    /** Forgets the snooze due at this time; one set again since then stays. */
    static synchronized void unsnooze(Context c, String reminderId, long when) {
        JSONObject all = read(c, K_SNOOZED);
        JSONObject s = all.optJSONObject(reminderId);
        if (s == null || s.optLong("when") != when) return;
        all.remove(reminderId);
        write(c, K_SNOOZED, all);
    }

    static synchronized void clear(Context c) {
        prefs(c).edit().clear().apply();
    }

    private static String text(JSONObject o, String name) {
        return o.has(name) ? o.optString(name) : null;
    }

    private static List<String> names(JSONObject o) {
        List<String> out = new ArrayList<>();
        for (Iterator<String> i = o.keys(); i.hasNext(); ) out.add(i.next());
        return out;
    }
}
