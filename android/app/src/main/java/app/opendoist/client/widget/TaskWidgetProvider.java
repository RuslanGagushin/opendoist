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
 * The task list widget: a header (list name, count, refresh, add) over a
 * scrolling list of tasks with a round checkbox each, like Todoist's.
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
        int count = WidgetStore.tasks(context, list).size();
        boolean signedIn = WidgetStore.token(context) != null;

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks);
        views.setTextViewText(R.id.widget_title, WidgetStore.title(context, list));
        views.setTextViewText(R.id.widget_count, count > 0 ? String.valueOf(count) : "");
        views.setTextViewText(R.id.widget_empty, context.getString(signedIn ? R.string.widget_empty : R.string.widget_signed_out));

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

        // Title: open this list in the app. Plus: quick add into it. Arrows: reload now.
        views.setOnClickPendingIntent(R.id.widget_header, openApp(context, widgetId * 4 + 1, OPEN_LIST, list));
        views.setOnClickPendingIntent(R.id.widget_add, openApp(context, widgetId * 4 + 2, QUICK_ADD, list));
        Intent refresh = new Intent(context, TaskWidgetProvider.class).setAction(ACTION_REFRESH);
        views.setOnClickPendingIntent(R.id.widget_refresh,
                PendingIntent.getBroadcast(context, widgetId * 4 + 3, refresh, PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag()));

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
