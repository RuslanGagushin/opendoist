package app.opendoist.client.widget;

import android.content.Intent;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import android.Manifest;
import android.app.AlarmManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import android.graphics.Color;
import android.view.Window;

import androidx.activity.OnBackPressedCallback;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

/**
 * Bridge between the web app and the home-screen widget:
 *  - setData: the app hands over its account and current tasks and projects,
 *  - clear: sign-out,
 *  - claimPendingCompletions: completions made on the widget while offline,
 *  - getLaunchAction / "widgetAction" event: what the widget asked the app to open.
 */
@CapacitorPlugin(
        name = "OpenDoistWidget",
        permissions = {@Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})})
public class OpenDoistWidgetPlugin extends Plugin {

    /**
     * System Back goes to the web app first, which closes its open menu, dialog or sheet,
     * or returns to the previous screen; it calls exitApp when nothing is left. Until the
     * app listens (still loading), Back behaves as usual.
     */
    private final OnBackPressedCallback back = new OnBackPressedCallback(true) {
        @Override
        public void handleOnBackPressed() {
            if (hasListeners("backButton")) {
                notifyListeners("backButton", new JSObject());
            } else {
                setEnabled(false);
                getActivity().getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        }
    };

    @Override
    public void load() {
        getActivity().runOnUiThread(() -> getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), back));
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        // Like Back on a launcher screen: the app goes to the background and keeps its state.
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }

    /**
     * The system font size (Settings → Display → Font size) as a factor, 1 by default.
     * The app sets its root font size from it, so its text follows the setting as native
     * text does, while icons and touch areas keep their size. A change of the setting
     * recreates the activity (fontScale is not in configChanges), which reloads the app.
     */
    @PluginMethod
    public void fontScale(PluginCall call) {
        JSObject r = new JSObject();
        r.put("scale", getContext().getResources().getConfiguration().fontScale);
        call.resolve(r);
    }

    /**
     * Status and navigation bars in the app's theme (light or dark, chosen in the app, not
     * only the system's). On Android 15+ the WebView sits between the bars, so the window
     * behind them takes the colour; on older versions the bars themselves do.
     */
    @PluginMethod
    public void setSystemBars(PluginCall call) {
        final boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        int parsed;
        try {
            parsed = Color.parseColor(call.getString("color", dark ? "#19191b" : "#ffffff"));
        } catch (IllegalArgumentException e) {
            parsed = dark ? 0xFF19191B : 0xFFFFFFFF;
        }
        final int color = parsed;
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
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

    @PluginMethod
    public void setData(PluginCall call) {
        String server = call.getString("server");
        String token = call.getString("token");
        JSArray tasks = call.getArray("tasks");
        JSArray projects = call.getArray("projects");
        JSArray reminders = call.getArray("reminders");
        synchronized (WidgetStore.class) {
            if (server != null && token != null) WidgetStore.setAccount(getContext(), server, token, call.getBoolean("keepOpenSubtasks", false));
            WidgetStore.setAlarmOptions(getContext(), call.getInt("autoMinutes", 0), call.getArray("pendingTasks"));
            WidgetStore.setData(getContext(), tasks != null ? tasks.toString() : null, projects != null ? projects.toString() : null);
            if (reminders != null) WidgetStore.setReminders(getContext(), reminders.toString());
        }
        TaskWidgetProvider.updateAll(getContext());
        ReminderScheduler.reschedule(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        WidgetStore.clear(getContext());
        TaskWidgetProvider.updateAll(getContext());
        ReminderScheduler.reschedule(getContext()); // no account: every alarm is removed
        call.resolve();
    }

    @PluginMethod
    public void claimPendingCompletions(PluginCall call) {
        JSArray items = new JSArray();
        if (call.getString("token", "").equals(WidgetStore.token(getContext()))) {
            for (String id : WidgetStore.pending(getContext())) {
                if (!WidgetStore.claim(getContext(), id)) continue;
                JSObject item = new JSObject();
                item.put("id", id);
                item.put("date", WidgetStore.occurrence(getContext(), id));
                items.put(item);
            }
        }
        JSObject out = new JSObject();
        out.put("items", items);
        call.resolve(out);
    }

    @PluginMethod
    public void finishCompletion(PluginCall call) {
        if (call.getString("token", "").equals(WidgetStore.token(getContext()))) {
            WidgetStore.finish(getContext(), call.getString("id"), call.getBoolean("saved", false));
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
        return NotificationManagerCompat.from(getContext()).areNotificationsEnabled() ? "granted" : "denied";
    }

    private boolean exactAlarms() {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) getContext().getSystemService(android.content.Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    @PluginMethod
    public void notificationStatus(PluginCall call) {
        JSObject out = new JSObject();
        out.put("notifications", notificationState());
        out.put("exactAlarms", exactAlarms());
        call.resolve(out);
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationsAnswered");
            return;
        }
        JSObject out = new JSObject();
        out.put("notifications", notificationState());
        call.resolve(out);
    }

    @PermissionCallback
    private void notificationsAnswered(PluginCall call) {
        JSObject out = new JSObject();
        out.put("notifications", notificationState());
        call.resolve(out);
    }

    /** Android 12+: the "Alarms & reminders" page for this app, to allow exact alarms. */
    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31) {
            Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        }
        call.resolve();
    }

    @PluginMethod
    public void getLaunchAction(PluginCall call) {
        Intent intent = getActivity() != null ? getActivity().getIntent() : null;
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
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        JSObject action = actionOf(intent);
        if (action != null) notifyListeners("widgetAction", action);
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
}
