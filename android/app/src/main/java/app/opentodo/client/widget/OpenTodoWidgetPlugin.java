package app.opentodo.client.widget;

import android.content.Intent;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Bridge between the web app and the home-screen widget:
 *  - setData: the app hands over its account and current tasks and projects,
 *  - clear: sign-out,
 *  - takePendingCompletions: completions made on the widget while offline,
 *  - getLaunchAction / "widgetAction" event: what the widget asked the app to open.
 */
@CapacitorPlugin(name = "OpenTodoWidget")
public class OpenTodoWidgetPlugin extends Plugin {

    @PluginMethod
    public void setData(PluginCall call) {
        String server = call.getString("server");
        String token = call.getString("token");
        JSArray tasks = call.getArray("tasks");
        JSArray projects = call.getArray("projects");
        if (server != null && token != null) WidgetStore.setAccount(getContext(), server, token);
        WidgetStore.setData(getContext(), tasks != null ? tasks.toString() : null, projects != null ? projects.toString() : null);
        TaskWidgetProvider.updateAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        WidgetStore.clear(getContext());
        TaskWidgetProvider.updateAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void takePendingCompletions(PluginCall call) {
        JSArray ids = new JSArray();
        for (String id : WidgetStore.takePending(getContext())) ids.put(id);
        JSObject out = new JSObject();
        out.put("ids", ids);
        call.resolve(out);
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
