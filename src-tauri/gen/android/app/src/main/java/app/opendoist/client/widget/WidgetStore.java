package app.opendoist.client.widget;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import app.opendoist.client.R;

/**
 * What the widget knows, kept in SharedPreferences: the server and token, the last
 * copy of tasks and projects (written by the app, or fetched by the widget itself),
 * completions made on the widget that the server has not confirmed yet, and which
 * list each widget shows.
 */
public final class WidgetStore {
    private static final String PREFS = "opendoist_widget";
    private static final String K_SERVER = "server";
    private static final String K_TOKEN = "token";
    private static final String K_TASKS = "tasks";
    private static final String K_PROJECTS = "projects";
    private static final String K_PENDING = "pending_completions";
    private static final String K_LIST = "list_";
    private static final String K_OPACITY = "opacity_";
    private static final String K_REMINDERS = "reminders";
    private static final String K_KEEP_OPEN = "keep_open_subtasks";
    private static final String K_AUTO = "auto_minutes";
    private static final String K_LOCAL = "local_task_ids";
    private static final String K_SCHEDULED = "scheduled_reminders";

    public static final String LIST_TODAY = "today";
    public static final String LIST_INBOX = "inbox";
    public static final String LIST_UPCOMING = "upcoming";
    public static final String LIST_PROJECT = "project:";
    static final int MIN_OPACITY = 75;
    static final int MAX_OPACITY = 100;

    private WidgetStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ---- account and data -------------------------------------------------

    public static synchronized void setAccount(Context c, String server, String token, boolean keepOpen) {
        if (token(c) != null && (!token.equals(token(c)) || !server.equals(server(c)))) clear(c);
        SharedPreferences.Editor edit = prefs(c).edit().putString(K_SERVER, server).putBoolean(K_KEEP_OPEN, keepOpen);
        // Encrypted once: a new token, or one an earlier version left as it was.
        if (!token.equals(token(c)) || !TokenVault.sealed(prefs(c).getString(K_TOKEN, null))) {
            String sealed = TokenVault.seal(token);
            edit.putString(K_TOKEN, sealed != null ? sealed : token);
        }
        edit.apply();
    }

    public static String server(Context c) {
        return prefs(c).getString(K_SERVER, null);
    }

    // The last token decrypted, beside its saved form: every request and redraw asks for it.
    private static String openedFrom;
    private static String opened;

    /** A saved account, even when the Keystore cannot open its token just now. */
    static boolean signedIn(Context c) {
        return prefs(c).getString(K_TOKEN, null) != null;
    }

    public static synchronized String token(Context c) {
        String saved = prefs(c).getString(K_TOKEN, null);
        if (saved == null) return null;
        if (!saved.equals(openedFrom) || opened == null) {
            opened = TokenVault.open(saved);
            openedFrom = saved;
        }
        return opened;
    }

    static int autoMinutes(Context c) {
        return prefs(c).getInt(K_AUTO, 0);
    }

    static void setAlarmOptions(Context c, int minutes, JSONArray local) {
        Set<String> ids = new HashSet<>();
        if (local != null) {
            for (int i = 0; i < local.length(); i++) ids.add(local.optString(i));
        }
        prefs(c).edit().putInt(K_AUTO, minutes).putStringSet(K_LOCAL, ids).apply();
    }

    // Background downloads must not undo local creates, edits or deletions waiting for sync.
    static String mergeLocal(Context c, JSONArray remote, boolean reminders) throws JSONException {
        Set<String> ids = prefs(c).getStringSet(K_LOCAL, Collections.emptySet());
        if (ids.isEmpty()) return remote.toString();
        String field = reminders ? "task_id" : "id";
        JSONArray local = new JSONArray(prefs(c).getString(reminders ? K_REMINDERS : K_TASKS, "[]"));
        JSONArray merged = new JSONArray();
        for (int i = 0; i < remote.length(); i++) {
            JSONObject row = remote.getJSONObject(i);
            if (!ids.contains(row.optString(field))) merged.put(row);
        }
        for (int i = 0; i < local.length(); i++) {
            JSONObject row = local.getJSONObject(i);
            if (ids.contains(row.optString(field))) merged.put(row);
        }
        return merged.toString();
    }

    public static void setData(Context c, String tasksJson, String projectsJson) {
        SharedPreferences.Editor e = prefs(c).edit();
        if (tasksJson != null) e.putString(K_TASKS, tasksJson);
        if (projectsJson != null) e.putString(K_PROJECTS, projectsJson);
        e.apply();
    }

    public static void setReminders(Context c, String remindersJson) {
        if (remindersJson != null) prefs(c).edit().putString(K_REMINDERS, remindersJson).apply();
    }

    public static String remindersJson(Context c) {
        return prefs(c).getString(K_REMINDERS, "[]");
    }

    /** Raw task objects by id, for the reminder scheduler. */
    public static Map<String, JSONObject> taskObjects(Context c) {
        Map<String, JSONObject> out = new HashMap<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString(K_TASKS, "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                out.put(o.optString("id"), o);
            }
        } catch (JSONException ignored) {
        }
        return out;
    }

    public static Set<String> scheduled(Context c) {
        return new HashSet<>(prefs(c).getStringSet(K_SCHEDULED, Collections.<String>emptySet()));
    }

    public static void setScheduled(Context c, Set<String> ids) {
        prefs(c).edit().putStringSet(K_SCHEDULED, ids).apply();
    }

    /** Sign-out: forget the account and its data; widget settings stay. */
    public static synchronized void clear(Context c) {
        SharedPreferences.Editor edit = prefs(c).edit();
        for (String id : pending(c)) edit.remove("occurrence_" + id);
        claimed.clear();
        ReminderLedger.clear(c);
        edit.remove(K_SERVER).remove(K_TOKEN).remove(K_TASKS).remove(K_PROJECTS).remove(K_PENDING).remove(K_REMINDERS).remove(K_LOCAL).remove(K_AUTO).remove(K_KEEP_OPEN).apply();
    }

    // ---- completions made on the widget -----------------------------------

    public static synchronized Set<String> pending(Context c) {
        return new LinkedHashSet<>(prefs(c).getStringSet(K_PENDING, Collections.<String>emptySet()));
    }

    // A background retry and the app must never send the same occurrence concurrently.
    private static final Set<String> claimed = new HashSet<>();

    static synchronized boolean claim(Context c, String id) {
        return pending(c).contains(id) && claimed.add(id);
    }

    static synchronized void finish(Context c, String id, boolean saved) {
        if (claimed.remove(id) && saved) removePending(c, id);
    }

    static String occurrence(Context c, String id) {
        return prefs(c).getString("occurrence_" + id, null);
    }

    static synchronized void addPending(Context c, List<String> ids) {
        Set<String> pending = pending(c);
        Map<String, JSONObject> tasks = taskObjects(c);
        SharedPreferences.Editor edit = prefs(c).edit();
        for (String id : ids) {
            // A mark still waiting moves to the date now completed, unless it is being sent.
            if (!pending.add(id) && claimed.contains(id)) continue;
            String date = occurrenceOf(tasks.get(id));
            if (!date.isEmpty()) edit.putString("occurrence_" + id, date);
        }
        edit.putStringSet(K_PENDING, pending).apply();
    }

    /** The date a repeating task stands on; "" for a task that does not repeat. */
    static String occurrenceOf(JSONObject task) {
        if (task == null || task.isNull("recurrence") || task.optString("recurrence").isEmpty()) return "";
        JSONObject due = task.optJSONObject("due");
        return due == null ? "" : due.optString("date");
    }

    /**
     * Whether "Done" in a notification still means what it showed. shown is what occurrenceOf
     * gave then, or null for a notification from before the app's update: that one is taken
     * only for a task known not to repeat.
     */
    static boolean stillShown(Context c, String taskId, String shown) {
        JSONObject task = taskObjects(c).get(taskId);
        if (shown == null) return task != null && occurrenceOf(task).isEmpty();
        return shown.equals(occurrenceOf(task));
    }

    private static void removePending(Context c, String id) {
        Set<String> remaining = pending(c);
        remaining.remove(id);
        prefs(c).edit().putStringSet(K_PENDING, remaining).remove("occurrence_" + id).apply();
    }

    // ---- per-widget settings ------------------------------------------------

    static void setOptions(Context c, int widgetId, String list, int opacity) {
        prefs(c).edit()
                .putString(K_LIST + widgetId, list)
                .putInt(K_OPACITY + widgetId, opacity)
                .apply();
    }

    public static String list(Context c, int widgetId) {
        return prefs(c).getString(K_LIST + widgetId, LIST_TODAY);
    }

    static int opacity(Context c, int widgetId) {
        return prefs(c).getInt(K_OPACITY + widgetId, MAX_OPACITY);
    }

    static int backgroundAlpha(int opacity) {
        return Math.round(255 * opacity / 100f);
    }

    public static void forget(Context c, int widgetId) {
        prefs(c).edit().remove(K_LIST + widgetId).remove(K_OPACITY + widgetId).apply();
    }

    // ---- reading ------------------------------------------------------------

    public static final class Project {
        public final String id;
        public final String name;
        public final String color;

        Project(String id, String name, String color) {
            this.id = id;
            this.name = name;
            this.color = color;
        }
    }

    public static final class Task {
        public String id;
        public String title;
        public int priority;
        public String dueDate; // yyyy-MM-dd or null
        public String dueTime; // HH:mm or null
        public String projectId;
        public boolean recurring;
        double position;
    }

    public static List<Project> projects(Context c) {
        List<Project> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString(K_PROJECTS, "[]"));
            List<JSONObject> items = new ArrayList<>();
            for (int i = 0; i < a.length(); i++) {
                JSONObject p = a.getJSONObject(i);
                if (!p.isNull("deleted_at") && p.optLong("deleted_at", 0) > 0) continue;
                if (p.optBoolean("archived", false)) continue;
                items.add(p);
            }
            Collections.sort(items, (x, y) -> Double.compare(x.optDouble("position", 0), y.optDouble("position", 0)));
            for (JSONObject p : items) out.add(new Project(p.optString("id"), p.optString("name"), p.optString("color", "#808080")));
        } catch (JSONException ignored) {
        }
        return out;
    }

    private static Set<String> archivedProjects(Context c) {
        Set<String> out = new HashSet<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString(K_PROJECTS, "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject p = a.getJSONObject(i);
                if (p.optBoolean("archived", false)) out.add(p.optString("id"));
            }
        } catch (JSONException ignored) {
        }
        return out;
    }

    public static Project project(Context c, String id) {
        if (id == null) return null;
        for (Project p : projects(c)) if (p.id.equals(id)) return p;
        return null;
    }

    public static String title(Context c, String list) {
        if (LIST_INBOX.equals(list)) return c.getString(R.string.widget_list_inbox);
        if (LIST_UPCOMING.equals(list)) return c.getString(R.string.widget_list_upcoming);
        if (list != null && list.startsWith(LIST_PROJECT)) {
            Project p = project(c, list.substring(LIST_PROJECT.length()));
            return p != null ? p.name : c.getString(R.string.widget_project);
        }
        return c.getString(R.string.widget_list_today);
    }

    /** Open top-level tasks of a list, in the order the app shows them. */
    public static List<Task> tasks(Context c, String list) {
        List<Task> all = new ArrayList<>();
        Set<String> open = new HashSet<>();
        Map<String, String> parents = new HashMap<>();
        Set<String> pending = pending(c);
        try {
            JSONArray a = new JSONArray(prefs(c).getString(K_TASKS, "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                if (o.optLong("completed_at", 0) > 0 || o.optLong("deleted_at", 0) > 0) continue;
                if (o.optBoolean("skipped", false)) continue;
                String id = o.optString("id");
                if (id.startsWith("tmp:") || pending.contains(id)) continue;
                Task t = new Task();
                t.id = id;
                t.title = o.optString("title");
                t.priority = o.optInt("priority", 4);
                JSONObject due = o.optJSONObject("due");
                if (due != null) {
                    t.dueDate = due.optString("date", null);
                    t.dueTime = due.has("time") ? due.optString("time", null) : null;
                }
                t.projectId = o.isNull("project_id") ? null : o.optString("project_id", null);
                Object rec = o.opt("recurrence");
                t.recurring = rec instanceof String && !((String) rec).isEmpty() || Boolean.TRUE.equals(rec);
                t.position = o.optDouble("position", 0);
                open.add(id);
                if (!o.isNull("parent_id")) parents.put(id, o.optString("parent_id"));
                all.add(t);
            }
        } catch (JSONException ignored) {
        }

        String today = ymd(Calendar.getInstance());
        Set<String> archived = archivedProjects(c);
        List<Task> out = new ArrayList<>();
        for (Task t : all) {
            String parent = parents.get(t.id);
            if (parent != null && open.contains(parent)) continue; // sub-tasks show under their parent in the app
            // Tasks of archived projects stay out of the dated lists, as in the app.
            if (t.projectId != null && archived.contains(t.projectId)) continue;
            boolean keep;
            if (LIST_INBOX.equals(list)) keep = t.projectId == null;
            else if (LIST_UPCOMING.equals(list)) keep = t.dueDate != null;
            else if (list != null && list.startsWith(LIST_PROJECT)) keep = list.substring(LIST_PROJECT.length()).equals(t.projectId);
            else keep = t.dueDate != null && t.dueDate.compareTo(today) <= 0;
            if (keep) out.add(t);
        }

        if (LIST_TODAY.equals(list) || LIST_UPCOMING.equals(list) || list == null) {
            Collections.sort(out, (x, y) -> {
                int d = x.dueDate.compareTo(y.dueDate);
                if (d != 0) return d;
                String tx = x.dueTime != null ? x.dueTime : "99";
                String ty = y.dueTime != null ? y.dueTime : "99";
                d = tx.compareTo(ty);
                if (d != 0) return d;
                d = Integer.compare(x.priority, y.priority);
                return d != 0 ? d : Double.compare(x.position, y.position);
            });
        } else {
            Collections.sort(out, (x, y) -> Double.compare(x.position, y.position));
        }
        return out;
    }

    /**
     * The task and its open sub-tasks at any depth, as the app completes them together.
     * A repeating task, at any depth, only moves to its next date, so its sub-tasks stay.
     */
    public static List<String> withOpenSubtasks(Context c, String id) {
        List<String> out = new ArrayList<>();
        out.add(id);
        if (prefs(c).getBoolean(K_KEEP_OPEN, false)) return out;
        Map<String, JSONObject> all = taskObjects(c);
        for (int i = 0; i < out.size(); i++) {
            String parent = out.get(i);
            JSONObject task = all.get(parent);
            Object rec = task == null ? null : task.opt("recurrence");
            if (rec instanceof String && !((String) rec).isEmpty()) continue;
            for (JSONObject o : all.values()) {
                if (o.isNull("parent_id") || !parent.equals(o.optString("parent_id"))) continue;
                if (o.optLong("completed_at", 0) > 0 || o.optLong("deleted_at", 0) > 0) continue;
                String child = o.optString("id");
                if (!child.startsWith("tmp:") && !out.contains(child)) out.add(child);
            }
        }
        return out;
    }

    /** Marks a task completed in the stored copy, so the list stays right until the next refresh. */
    public static synchronized void markCompleted(Context c, String id) {
        try {
            JSONArray a = new JSONArray(prefs(c).getString(K_TASKS, "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                if (id.equals(o.optString("id"))) {
                    o.put("completed_at", System.currentTimeMillis());
                    break;
                }
            }
            prefs(c).edit().putString(K_TASKS, a.toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    static String ymd(Calendar cal) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.getTime());
    }
}
