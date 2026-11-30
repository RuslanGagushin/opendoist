package app.opendoist.client.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.SeekBar;
import android.widget.Spinner;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.List;

import app.opendoist.client.R;

/** Setup on placement and later edits from the launcher or the widget's settings button. */
public class WidgetConfigActivity extends AppCompatActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        int widgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID);
        Intent result = new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        setResult(RESULT_CANCELED, result);

        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        AppWidgetProviderInfo info = manager.getAppWidgetInfo(widgetId);
        if (info == null || !new ComponentName(this, TaskWidgetProvider.class).equals(info.provider)) {
            finish();
            return;
        }

        List<String> keys = new ArrayList<>();
        List<String> names = new ArrayList<>();
        keys.add(WidgetStore.LIST_TODAY);
        names.add(getString(R.string.widget_list_today));
        keys.add(WidgetStore.LIST_INBOX);
        names.add(getString(R.string.widget_list_inbox));
        keys.add(WidgetStore.LIST_UPCOMING);
        names.add(getString(R.string.widget_list_upcoming));
        for (WidgetStore.Project p : WidgetStore.projects(this)) {
            keys.add(WidgetStore.LIST_PROJECT + p.id);
            names.add(p.name);
        }
        String currentList = WidgetStore.list(this, widgetId);
        if (!keys.contains(currentList)) {
            keys.add(currentList);
            names.add(WidgetStore.title(this, currentList));
        }

        setContentView(R.layout.widget_config);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        boolean light = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                != Configuration.UI_MODE_NIGHT_YES;
        WindowInsetsControllerCompat barsController = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        barsController.setAppearanceLightStatusBars(light);
        barsController.setAppearanceLightNavigationBars(light);
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.config_screen), (view, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return insets;
        });

        ViewCompat.setAccessibilityHeading(findViewById(R.id.config_title), true);
        Spinner list = findViewById(R.id.config_list);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        list.setAdapter(adapter);
        list.setSelection(keys.indexOf(currentList));

        View preview = findViewById(R.id.config_preview);
        TextView previewTitle = preview.findViewById(R.id.widget_title);
        list.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                previewTitle.setText(names.get(position));
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {}
        });

        SeekBar opacity = findViewById(R.id.config_opacity_slider);
        TextView opacityValue = findViewById(R.id.config_opacity_value);
        opacity.setMax(WidgetStore.MAX_OPACITY - WidgetStore.MIN_OPACITY);
        opacity.setKeyProgressIncrement(1);
        opacity.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                showOpacity(preview, opacityValue, bar, progress + WidgetStore.MIN_OPACITY);
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {}

            @Override
            public void onStopTrackingTouch(SeekBar bar) {}
        });
        int savedOpacity = WidgetStore.opacity(this, widgetId);
        opacity.setProgress(savedOpacity - WidgetStore.MIN_OPACITY);
        showOpacity(preview, opacityValue, opacity, savedOpacity);

        Button refresh = findViewById(R.id.config_refresh);
        refresh.setVisibility(WidgetStore.token(this) == null ? View.GONE : View.VISIBLE);
        refresh.setOnClickListener(view -> {
            TaskWidgetProvider.requestRefresh(this);
            refresh.setText(R.string.widget_refresh_requested);
            refresh.announceForAccessibility(refresh.getText());
            refresh.postDelayed(() -> refresh.setText(R.string.widget_refresh), 2000);
        });

        findViewById(R.id.config_cancel).setOnClickListener(view -> finish());
        findViewById(R.id.config_save).setOnClickListener(view -> {
            WidgetStore.setOptions(this, widgetId, keys.get(list.getSelectedItemPosition()),
                    opacity.getProgress() + WidgetStore.MIN_OPACITY);
            TaskWidgetProvider.render(this, manager, widgetId);
            manager.notifyAppWidgetViewDataChanged(new int[] {widgetId}, R.id.widget_list);
            setResult(RESULT_OK, result);
            finish();
        });
    }

    private void showOpacity(View preview, TextView value, SeekBar slider, int opacity) {
        String percent = NumberFormat.getPercentInstance().format(opacity / 100.0);
        value.setText(percent);
        ViewCompat.setStateDescription(slider, percent);
        int alpha = WidgetStore.backgroundAlpha(opacity);
        preview.findViewById(R.id.widget_header_band).getBackground().mutate().setAlpha(alpha);
        preview.findViewById(R.id.widget_body_band).getBackground().mutate().setAlpha(alpha);
    }
}
