package app.opendoist.client.widget;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import android.Manifest;
import android.app.AlarmManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import android.graphics.Color;
import android.view.Window;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.io.File;

import org.json.JSONArray;

import app.tauri.PermissionState;
import app.tauri.annotation.Command;
import app.tauri.annotation.Permission;
import app.tauri.annotation.PermissionCallback;
import app.tauri.annotation.TauriPlugin;
import app.tauri.plugin.Invoke;
import app.tauri.plugin.JSArray;
import app.tauri.plugin.JSObject;
import app.tauri.plugin.Plugin;

/**
 * Bridge between the web app and what stays in Java, registered in src-tauri/src/android.rs:
 *  - getSession / setSession: the session kept by the Keystore,
 *  - setData: the app hands over its account and current tasks and projects,
 *  - clear: sign-out,
 *  - claimPendingCompletions: completions made on the widget while offline,
 *  - "completions" event: the widget or a notification finished sending completions, or failed to,
 *  - getLaunchAction / "widgetAction" event: what the widget asked the app to open.
 */
@TauriPlugin(
        permissions = {@Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})})
public class OpenDoistPlugin extends Plugin {

    private final Activity activity;

    public OpenDoistPlugin(Activity activity) {
        super(activity);
        this.activity = activity;
        WidgetApi.onCompletions = () -> activity.runOnUiThread(() -> trigger("completions", new JSObject()));
    }

    private Context context() {
        return activity.getApplicationContext();
    }

    /** The WebView does not reliably tell the page that the app is on screen again. */
    @Override
    public void onResume(AppCompatActivity activity) {
        trigger("resume", new JSObject());
    }

    /** A link in the page: the browser opens it, not the app (src-tauri/src/android.rs). */
    @Command
    public void openUrl(Invoke call) {
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(call.getArgs().getString("url"))));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("no browser");
        }
    }

    /** A downloaded update: Android's installer asks the user, and first for the right to install. */
    @Command
    public void installApk(Invoke call) {
        File apk = new File(call.getArgs().getString("path"));
        Uri uri;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", apk);
        } else {
            // The installer of Android 6 reads files only.
            apk.getParentFile().setExecutable(true, false);
            apk.setReadable(true, false);
            uri = Uri.fromFile(apk);
        }
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("no installer");
        }
    }

    /** System Back, with nothing left to close in the page (src/lib/widget.ts). */
    @Command
    public void exitApp(Invoke call) {
        // Like Back on a launcher screen: the app goes to the background and keeps its state.
        activity.runOnUiThread(() -> activity.moveTaskToBack(true));
        call.resolve();
    }

    /**
     * Status and navigation bars in the app's theme (light or dark, chosen in the app, not
     * only the system's). On Android 15+ the WebView sits between the bars, so the window
     * behind them takes the colour; on older versions the bars themselves do.
     */
    @Command
    public void setSystemBars(Invoke call) {
        JSObject args = call.getArgs();
        final boolean dark = args.getBoolean("dark", false);
        int parsed;
        try {
            parsed = Color.parseColor(args.getString("color", dark ? "#19191b" : "#ffffff"));
        } catch (IllegalArgumentException e) {
            parsed = dark ? 0xFF19191B : 0xFFFFFFFF;
        }
        final int color = parsed;
        activity.runOnUiThread(() -> {
            Window w = activity.getWindow();
            w.getDecorView().setBackgroundColor(color);
            if (Build.VERSION.SDK_INT < 35) {
                w.setStatusBarColor(color);
                w.setNavigationBarColor(color);
            }
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(w, w.getDecorView());
            bars.setAppearanceLightStatusBars(!dark);
            bars.setAppearanceLightNavigationBars(!dark);
        });
        call.resolve();
    }

    @Command
    public void setData(Invoke call) {
        JSObject args = call.getArgs();
        String server = args.getString("server");
        String token = args.getString("token");
        JSONArray tasks = args.optJSONArray("tasks");
        JSONArray projects = args.optJSONArray("projects");
        JSONArray reminders = args.optJSONArray("reminders");
        synchronized (WidgetStore.class) {
            if (server != null && token != null) WidgetStore.setAccount(context(), server, token, args.getBoolean("keepOpenSubtasks", false));
            WidgetStore.setAlarmOptions(context(), args.getInteger("autoMinutes", 0), args.optJSONArray("pendingTasks"));
            WidgetStore.setData(context(), tasks != null ? tasks.toString() : null, projects != null ? projects.toString() : null);
            if (reminders != null) WidgetStore.setReminders(context(), reminders.toString());
        }
        TaskWidgetProvider.updateAll(context());
        ReminderScheduler.reschedule(context());
        call.resolve();
    }

    @Command
    public void clear(Invoke call) {
        WidgetStore.clear(context());
        TaskWidgetProvider.updateAll(context());
        ReminderScheduler.reschedule(context()); // no account: every alarm is removed
        call.resolve();
    }

    @Command
    public void claimPendingCompletions(Invoke call) {
        JSObject args = call.getArgs();
        JSArray items = new JSArray();
        if (args.getString("token", "").equals(WidgetStore.token(context()))) {
            for (String id : WidgetStore.pending(context())) {
                if (!WidgetStore.claim(context(), id)) continue;
                JSObject item = new JSObject();
                item.put("id", id);
                item.put("date", WidgetStore.occurrence(context(), id));
                items.put(item);
            }
        }
        JSObject out = new JSObject();
        out.put("items", items);
        call.resolve(out);
    }

    @Command
    public void finishCompletion(Invoke call) {
        JSObject args = call.getArgs();
        if (args.getString("token", "").equals(WidgetStore.token(context()))) {
            WidgetStore.finish(context(), args.getString("id"), args.getBoolean("saved", false));
        }
        call.resolve();
    }

    // ---- notifications ---------------------------------------------------

    private String notificationState() {
        if (Build.VERSION.SDK_INT >= 33) {
            PermissionState s = getPermissionState("notifications");
            if (s == PermissionState.GRANTED) return "granted";
            if (s == PermissionState.DENIED) return "denied";
            return "prompt";
        }
        // Before Android 13 notifications need no permission, only the app's switch.
        return NotificationManagerCompat.from(context()).areNotificationsEnabled() ? "granted" : "denied";
    }

    private boolean exactAlarms() {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) context().getSystemService(android.content.Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    @Command
    public void notificationStatus(Invoke call) {
        JSObject out = new JSObject();
        out.put("notifications", notificationState());
        out.put("exactAlarms", exactAlarms());
        call.resolve(out);
    }

    @Command
    public void requestNotifications(Invoke call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationsAnswered");
            return;
        }
        JSObject out = new JSObject();
        out.put("notifications", notificationState());
        call.resolve(out);
    }

    @PermissionCallback
    private void notificationsAnswered(Invoke call) {
        JSObject out = new JSObject();
        out.put("notifications", notificationState());
        call.resolve(out);
    }

    /** Android 12+: the "Alarms & reminders" page for this app, to allow exact alarms. */
    @Command
    public void openExactAlarmSettings(Invoke call) {
        if (Build.VERSION.SDK_INT >= 31) {
            Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + context().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context().startActivity(i);
        }
        call.resolve();
    }

    @Command
    public void getLaunchAction(Invoke call) {
        Intent intent = activity.getIntent();
        JSObject out = actionOf(intent);
        if (intent != null) {
            // Read once: a later resume must not repeat it.
            intent.removeExtra(TaskWidgetProvider.EXTRA_ACTION);
            intent.removeExtra(TaskWidgetProvider.EXTRA_TASK);
            intent.removeExtra(TaskWidgetProvider.EXTRA_LIST);
        }
        call.resolve(out != null ? out : new JSObject());
    }

    @Override
    public void onNewIntent(Intent intent) {
        JSObject action = actionOf(intent);
        if (action != null) trigger("widgetAction", action);
    }

    private static JSObject actionOf(Intent intent) {
        if (intent == null) return null;
        String action = intent.getStringExtra(TaskWidgetProvider.EXTRA_ACTION);
        if (action == null) return null;
        JSObject o = new JSObject();
        o.put("action", action);
        o.put("taskId", intent.getStringExtra(TaskWidgetProvider.EXTRA_TASK));
        o.put("list", intent.getStringExtra(TaskWidgetProvider.EXTRA_LIST));
        return o;
    }

    // ---- the web app's session (server and token), kept encrypted; see src/lib/session.ts ----

    private static final String SESSION = "session";

    private SharedPreferences sessionPrefs() {
        return context().getSharedPreferences("opendoist_session", Context.MODE_PRIVATE);
    }

    @Command
    public void getSession(Invoke call) {
        JSObject out = new JSObject();
        out.put("value", TokenVault.open(sessionPrefs().getString(SESSION, null)));
        call.resolve(out);
    }

    /** Rejects when the value cannot be encrypted or saved: the web app then keeps it itself. */
    @Command
    public void setSession(Invoke call) {
        JSObject args = call.getArgs();
        String value = args.isNull("value") ? null : args.optString("value");
        String sealed = value == null ? null : TokenVault.seal(value);
        SharedPreferences.Editor edit = sessionPrefs().edit();
        if (sealed == null) edit.remove(SESSION);
        else edit.putString(SESSION, sealed);
        boolean saved = edit.commit();
        if (saved && (value == null || sealed != null)) call.resolve();
        else call.reject("not saved");
    }
}
