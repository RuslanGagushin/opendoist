package app.opendoist.client.widget;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

import app.opendoist.client.MainActivity;

/**
 * An invisible step between a widget row and what it does. A row tap opens the
 * task in the app; a checkbox tap completes the task without opening anything.
 * Being an activity (not a broadcast) lets it open the app on every Android version.
 */
public class WidgetActionActivity extends Activity {
    static final String EXTRA_ROW_ACTION = "ot_row_action";
    static final String ROW_OPEN = "open";
    static final String ROW_COMPLETE = "complete";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent in = getIntent();
        String action = in.getStringExtra(EXTRA_ROW_ACTION);
        String taskId = in.getStringExtra(TaskWidgetProvider.EXTRA_TASK);
        if (taskId != null) {
            if (ROW_COMPLETE.equals(action)) complete(taskId);
            else openTask(taskId);
        }
        finish();
        overridePendingTransition(0, 0);
    }

    private void openTask(String taskId) {
        Intent i = new Intent(this, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        i.putExtra(TaskWidgetProvider.EXTRA_ACTION, TaskWidgetProvider.OPEN_TASK);
        i.putExtra(TaskWidgetProvider.EXTRA_TASK, taskId);
        startActivity(i);
    }

    /**
     * The task leaves the widget at once. The server is told in the background; when
     * that fails (offline) the completion stays pending: the widget retries on its next
     * refresh, and the app picks it up and queues it with its other changes.
     */
    private void complete(final String taskId) {
        final android.content.Context app = getApplicationContext();
        WidgetStore.addPending(app, taskId);
        TaskWidgetProvider.updateAll(app);
        new Thread(() -> {
            try {
                if (WidgetApi.complete(app, taskId)) {
                    WidgetStore.markCompleted(app, taskId);
                    WidgetStore.removePending(app, taskId);
                    // A repeating task comes back with its next date: reload to show it.
                    WidgetApi.refresh(app);
                    TaskWidgetProvider.updateAll(app);
                }
            } catch (Exception ignored) {
                // stays pending
            }
        }, "opendoist-widget-complete").start();
    }
}
