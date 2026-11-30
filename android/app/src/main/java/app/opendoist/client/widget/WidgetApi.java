package app.opendoist.client.widget;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * The few OpenTodo REST calls the widget makes on its own: send completions and
 * reload tasks and projects. Same rules as the app: bearer token, no redirects
 * (so the token never goes to another host), short timeouts.
 */
public final class WidgetApi {
    private static final int TIMEOUT_MS = 8000;

    private WidgetApi() {}

    static final class Response {
        final int status;
        final String body;

        Response(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    static Response call(Context c, String method, String path, String json) throws IOException {
        String server = WidgetStore.server(c);
        String token = WidgetStore.token(c);
        if (server == null || token == null) throw new IOException("not signed in");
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
        call(c, "PATCH", "/reminders/" + id, body.toString());
    }

    /** Completes a task on the server. Returns true when the server took it (or the task is gone). */
    static boolean complete(Context c, String id) throws IOException {
        JSONObject body = new JSONObject();
        try {
            body.put("completed_at", System.currentTimeMillis());
        } catch (Exception ignored) {
        }
        Response r = call(c, "PATCH", "/tasks/" + id, body.toString());
        return r.status < 300 || r.status == 404;
    }

    /**
     * Completes a task from the widget or a notification: it leaves the widget at once
     * (with its open sub-tasks), then the server is told. Must run off the main thread.
     * What cannot be sent stays pending: the next refresh retries it, and the app picks
     * it up into its own queue.
     */
    static void completeNow(Context c, String taskId) {
        List<String> ids = WidgetStore.withOpenSubtasks(c, taskId);
        for (String id : ids) WidgetStore.addPending(c, id);
        TaskWidgetProvider.updateAll(c);
        boolean sent = false;
        for (String id : ids) {
            try {
                if (complete(c, id)) {
                    WidgetStore.markCompleted(c, id);
                    WidgetStore.removePending(c, id);
                    sent = true;
                }
            } catch (Exception ignored) {
                // stays pending
            }
        }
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
        if (WidgetStore.server(c) == null || WidgetStore.token(c) == null) return;
        try {
            for (String id : WidgetStore.pending(c)) {
                if (complete(c, id)) WidgetStore.removePending(c, id);
            }
            Response tasks = call(c, "GET", "/tasks", null);
            Response projects = call(c, "GET", "/projects", null);
            if (tasks.status == 200 && projects.status == 200) {
                WidgetStore.setData(c,
                        new JSONObject(tasks.body).optJSONArray("tasks").toString(),
                        new JSONObject(projects.body).optJSONArray("projects").toString());
            }
            Response reminders = call(c, "GET", "/reminders", null);
            if (reminders.status == 200) {
                WidgetStore.setReminders(c, new JSONObject(reminders.body).optJSONArray("reminders").toString());
            }
        } catch (Exception ignored) {
            // offline or the server is down: keep showing the last copy
        }
        // Reminders follow whatever is known now: new ones get alarms, gone ones lose them.
        ReminderScheduler.reschedule(c);
    }
}
