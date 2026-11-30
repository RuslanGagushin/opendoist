package app.opendoist.client.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.widget.ArrayAdapter;
import android.widget.ListView;

import java.util.ArrayList;
import java.util.List;

import app.opendoist.client.R;

/** Asked when a widget is placed (and from "reconfigure" on Android 12+): which list to show. */
public class WidgetConfigActivity extends Activity {
    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Backing out leaves the widget unplaced.
        setResult(RESULT_CANCELED);

        Bundle extras = getIntent().getExtras();
        if (extras != null) widgetId = extras.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }

        final List<String> keys = new ArrayList<>();
        List<String> names = new ArrayList<>();
        keys.add(WidgetStore.LIST_TODAY);
        names.add(getString(R.string.widget_list_today));
        keys.add(WidgetStore.LIST_INBOX);
        names.add(getString(R.string.widget_list_inbox));
        keys.add(WidgetStore.LIST_UPCOMING);
        names.add(getString(R.string.widget_list_upcoming));
        for (WidgetStore.Project p : WidgetStore.projects(this)) {
            keys.add(WidgetStore.LIST_PROJECT + p.id);
            names.add("#  " + p.name);
        }

        setTitle(R.string.widget_pick_list);
        setContentView(R.layout.widget_config);
        ListView listView = findViewById(R.id.config_list);
        listView.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, names));
        listView.setOnItemClickListener((parent, view, position, id) -> {
            WidgetStore.setList(this, widgetId, keys.get(position));
            TaskWidgetProvider.render(this, AppWidgetManager.getInstance(this), widgetId);
            AppWidgetManager.getInstance(this).notifyAppWidgetViewDataChanged(new int[] {widgetId}, R.id.widget_list);
            setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
            finish();
        });
    }
}
