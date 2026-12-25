package app.opendoist.client.widget;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;

/**
 * The few OpenTodo REST calls the widget makes on its own: send completions and
 * reload tasks and projects. Same rules as the app: bearer token, no redirects
 * (so the token never goes to another host), short timeouts.
 */
public final class WidgetApi {
    private static final int TIMEOUT_MS = 8000;

    /** Set while the app's page is alive: completions were sent, or could not be and wait for the app. */
    static volatile Runnable onCompletions;

    private WidgetApi() {}

    private static void completionsSettled() {
        Runnable listener = onCompletions;
        if (listener != null) listener.run();
    }

    static final class Response {
        final int status;
        final String body;

        Response(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private static Response call(Context c, String token, String method, String path, String json) throws IOException {
        String server;
        synchronized (WidgetStore.class) {
            server = WidgetStore.server(c);
            if (server == null || token == null || !token.equals(WidgetStore.token(c))) throw new IOException("session changed");
        }
        HttpURLConnection conn = (HttpURLConnection) new URL(server + "/api/v1" + path).openConnection();
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(TIMEOUT_MS);
            conn.setReadTimeout(TIMEOUT_MS);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Accept", "application/json");
            // Android's HttpURLConnection (OkHttp inside) accepts PATCH, unlike the plain JDK one.
            conn.setRequestMethod(method);
            if (json != null) {
                byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }
            }
            int status = conn.getResponseCode();
            InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            return new Response(status, in == null ? "" : read(in));
        } finally {
            conn.disconnect();
        }
    }

    private static String read(InputStream in) throws IOException {
        try (InputStream is = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString("UTF-8");
        }
    }

    /** Marks a reminder dismissed on the server, so other devices do not show it again. */
    static void dismissReminder(Context c, String id) throws IOException {
        JSONObject body = new JSONObject();
        try {
            body.put("dismissed_at", System.currentTimeMillis());
        } catch (Exception ignored) {
        }
        call(c, WidgetStore.token(c), "PATCH", "/reminders/" + id, body.toString());
    }

    /** Completes a task on the server. Returns true when the server took it (or the task is gone). */
    private static boolean complete(Context c, String token, String id) throws IOException {
        synchronized (WidgetStore.class) {
            if (!token.equals(WidgetStore.token(c)) || !WidgetStore.claim(c, id)) return false;
        }
        boolean done = false;
        try {
            String date = WidgetStore.occurrence(c, id);
            if (date != null) {
                Response current = call(c, token, "GET", "/tasks/" + id, null);
                if (current.status == 404) return done = true;
                if (current.status != 200) return false;
                JSONObject task = new JSONObject(current.body);
                JSONObject due = task.optJSONObject("due");
                if (due == null || !date.equals(due.optString("date")) || task.isNull("recurrence")
                        || task.optLong("completed_at") > 0) return done = true;
            }
            String body = new JSONObject().put("completed_at", System.currentTimeMillis()).toString();
            Response r = call(c, token, "PATCH", "/tasks/" + id, body);
            done = r.status < 300 || r.status == 404;
            synchronized (WidgetStore.class) {
                if (done && token.equals(WidgetStore.token(c))) WidgetStore.markCompleted(c, id);
            }
            return done;
        } catch (org.json.JSONException e) {
            throw new IOException(e);
        } finally {
            synchronized (WidgetStore.class) {
                if (token.equals(WidgetStore.token(c))) WidgetStore.finish(c, id, done);
            }
        }
    }

    /**
     * Completes a task from the widget or a notification: it leaves the widget at once
     * (with its open sub-tasks), then the server is told. Must run off the main thread.
     * What cannot be sent stays pending: the next refresh retries it, and the app picks
     * it up into its own queue.
     */
    static void completeNow(Context c, String taskId) {
        completeNow(c, taskId, false, null);
    }

    /**
     * "Done" in a notification: nothing happens when its repeating task has moved on
     * since the notification was shown. Must run off the main thread.
     */
    static void completeFromNotification(Context c, String taskId, String shown) {
        completeNow(c, taskId, true, shown);
    }

    private static void completeNow(Context c, String taskId, boolean notification, String shown) {
        String token;
        List<String> ids;
        synchronized (WidgetStore.class) {
            token = WidgetStore.token(c);
            if (token == null) return;
            if (notification && !WidgetStore.stillShown(c, taskId, shown)) return;
            ids = WidgetStore.withOpenSubtasks(c, taskId);
            WidgetStore.addPending(c, ids);
        }
        ReminderScheduler.reschedule(c);
        TaskWidgetProvider.updateAll(c);
        boolean sent = false;
        for (String id : ids) {
            try {
                if (complete(c, token, id)) sent = true;
            } catch (Exception ignored) {
                // stays pending
            }
        }
        completionsSettled();
        if (sent) {
            refresh(c); // a repeating task comes back with its next date
            TaskWidgetProvider.updateAll(c);
        }
    }

    /**
     * Sends completions still waiting, then reloads tasks and projects.
     * Network errors leave everything as it was; the next refresh tries again.
     */
    public static void refresh(Context c) {
        String token = WidgetStore.token(c);
        if (token == null) return;
        try {
            Set<String> waiting = WidgetStore.pending(c);
            try {
                for (String id : waiting) complete(c, token, id);
            } finally {
                // Failed ones too: the app passed them over while they were being sent.
                if (!waiting.isEmpty()) completionsSettled();
            }
            Response tasks = call(c, token, "GET", "/tasks", null);
            Response projects = call(c, token, "GET", "/projects", null);
            if (tasks.status == 200 && projects.status == 200) {
                JSONArray taskData = new JSONObject(tasks.body).getJSONArray("tasks");
                String projectData = new JSONObject(projects.body).getJSONArray("projects").toString();
                synchronized (WidgetStore.class) {
                    if (!token.equals(WidgetStore.token(c))) return;
                    WidgetStore.setData(c, WidgetStore.mergeLocal(c, taskData, false), projectData);
                }
            }
            Response reminders = call(c, token, "GET", "/reminders", null);
            if (reminders.status == 200) {
                JSONArray data = new JSONObject(reminders.body).getJSONArray("reminders");
                synchronized (WidgetStore.class) {
                    if (!token.equals(WidgetStore.token(c))) return;
                    WidgetStore.setReminders(c, WidgetStore.mergeLocal(c, data, true));
                }
            }
        } catch (Exception ignored) {
            // offline or the server is down: keep showing the last copy
        }
        // Reminders follow whatever is known now: new ones get alarms, gone ones lose them.
        ReminderScheduler.reschedule(c);
    }
}
