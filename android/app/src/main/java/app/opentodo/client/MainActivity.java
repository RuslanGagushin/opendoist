package app.opentodo.client;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import app.opentodo.client.widget.OpenTodoWidgetPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // App-local plugins are registered before the bridge starts.
        registerPlugin(OpenTodoWidgetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
