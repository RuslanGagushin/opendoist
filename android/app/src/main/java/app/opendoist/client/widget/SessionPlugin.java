package app.opendoist.client.widget;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The web app's session (server and token), kept encrypted; see src/lib/session.ts. */
@CapacitorPlugin(name = "OpenDoistSession")
public class SessionPlugin extends Plugin {
    private static final String KEY = "session";

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("opendoist_session", Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void get(PluginCall call) {
        JSObject out = new JSObject();
        out.put("value", TokenVault.open(prefs().getString(KEY, null)));
        call.resolve(out);
    }

    /** Rejects when the value cannot be encrypted or saved: the web app then keeps it itself. */
    @PluginMethod
    public void set(PluginCall call) {
        String value = call.getString("value");
        String sealed = value == null ? null : TokenVault.seal(value);
        SharedPreferences.Editor edit = prefs().edit();
        if (sealed == null) edit.remove(KEY);
        else edit.putString(KEY, sealed);
        boolean saved = edit.commit();
        if (saved && (value == null || sealed != null)) call.resolve();
        else call.reject("not saved");
    }
}
