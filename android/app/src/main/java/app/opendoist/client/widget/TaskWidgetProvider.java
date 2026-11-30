package app.opendoist.client.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;

import app.opendoist.client.MainActivity;
import app.opendoist.client.R;

/**
 * The task list widget: a header with the logo, list picker, settings and quick add over a scrolling task list.
 */
public class TaskWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_REFRESH = "app.opendoist.client.widget.REFRESH";

    // Extras MainActivity reads (through the OpenDoistWidget plugin) when the widget opens it.
    public static final String EXTRA_ACTION = "ot_widget_action";
    public static final String EXTRA_TASK = "ot_task_id";
    public static final String EXTRA_LIST = "ot_list";
    public static final String OPEN_TASK = "open_task";
    public static final String QUICK_ADD = "quick_add";
    public static final String OPEN_LIST = "open_list";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id);
        refreshInBackground(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_REFRESH.equals(intent.getAction())) {
            refreshInBackground(context);
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        for (int id : ids) WidgetStore.forget(context, id);
    }

    static void requestRefresh(Context context) {
        context.sendBroadcast(new Intent(context, TaskWidgetProvider.class).setAction(ACTION_REFRESH));
    }

    /** Reloads from the server off the main thread, then redraws every widget. */
    private void refreshInBackground(Context context) {
        final Context app = context.getApplicationContext();
        final PendingResult result = goAsync();
        new Thread(() -> {
            try {
                WidgetApi.refresh(app);
                updateAll(app);
            } finally {
                result.finish();
            }
        }, "opendoist-widget-refresh").start();
    }

    /** Redraws every OpenDoist widget from the stored data. */
    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TaskWidgetProvider.class));
        for (int id : ids) render(context, manager, id);
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    static void render(Context context, AppWidgetManager manager, int widgetId) {
        String list = WidgetStore.list(context, widgetId);
        boolean signedIn = WidgetStore.token(context) != null;

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks);
        int alpha = WidgetStore.backgroundAlpha(WidgetStore.opacity(context, widgetId));
        views.setImageViewResource(R.id.widget_header_surface, R.drawable.widget_header_bg);
        views.setImageViewResource(R.id.widget_surface, R.drawable.widget_body_bg);
        views.setInt(R.id.widget_header_surface, "setImageAlpha", alpha);
        views.setInt(R.id.widget_surface, "setImageAlpha", alpha);
        views.setTextViewText(R.id.widget_title, WidgetStore.title(context, list));
        views.setTextViewText(R.id.widget_empty, context.getString(signedIn ? R.string.widget_empty : R.string.widget_signed_out));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            views.setColor(R.id.widget_title, "setTextColor", R.color.widget_accent);
            views.setColor(R.id.widget_empty, "setTextColor", R.color.widget_text_2);
        }
        views.setImageViewResource(R.id.widget_logo_icon, R.drawable.widget_ic_logo);
        views.setImageViewResource(R.id.widget_chevron, R.drawable.widget_ic_chevron);
        views.setImageViewResource(R.id.widget_settings_icon, R.drawable.widget_ic_settings);
        views.setImageViewResource(R.id.widget_add_icon, R.drawable.widget_ic_add);
        views.setInt(R.id.widget_add_icon, "setBackgroundResource", R.drawable.widget_add_circle);

        // The list itself is filled by TaskWidgetService; a distinct data URI per widget
        // keeps Android from sharing one adapter between two widgets.
        Intent svc = new Intent(context, TaskWidgetService.class);
        svc.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        svc.setData(Uri.parse("opendoist-widget://list/" + widgetId));
        views.setRemoteAdapter(R.id.widget_list, svc);
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);

        // Rows fill in this template: open the task, or complete it from its checkbox.
        Intent tpl = new Intent(context, WidgetActionActivity.class);
        tpl.setData(Uri.parse("opendoist-widget://row/" + widgetId));
        views.setPendingIntentTemplate(R.id.widget_list,
                PendingIntent.getActivity(context, widgetId, tpl, PendingIntent.FLAG_UPDATE_CURRENT | mutableFlag()));

        // The logo opens the list in the app; the title and its chevron pick another list,
        // like the settings button, which also works on launchers without a reconfigure shortcut.
        views.setOnClickPendingIntent(R.id.widget_logo, openApp(context, widgetId * 4 + 1, OPEN_LIST, list));
        views.setOnClickPendingIntent(R.id.widget_add, openApp(context, widgetId * 4 + 2, QUICK_ADD, list));
        Intent settings = new Intent(context, WidgetConfigActivity.class)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        PendingIntent openSettings =
                PendingIntent.getActivity(context, widgetId, settings, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
        views.setOnClickPendingIntent(R.id.widget_header, openSettings);
        views.setOnClickPendingIntent(R.id.widget_settings, openSettings);

        manager.updateAppWidget(widgetId, views);
    }

    static PendingIntent openApp(Context context, int requestCode, String action, String list) {
        Intent i = new Intent(context, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        i.putExtra(EXTRA_ACTION, action);
        i.putExtra(EXTRA_LIST, list);
        return PendingIntent.getActivity(context, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag());
    }

    static int immutableFlag() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0;
    }

    /** List templates must stay mutable so each row can add its own extras. */
    static int mutableFlag() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0;
    }
}
