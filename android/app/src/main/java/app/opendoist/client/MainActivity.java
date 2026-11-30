package app.opendoist.client;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import app.opendoist.client.widget.OpenDoistWidgetPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // App-local plugins are registered before the bridge starts.
        registerPlugin(OpenDoistWidgetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
