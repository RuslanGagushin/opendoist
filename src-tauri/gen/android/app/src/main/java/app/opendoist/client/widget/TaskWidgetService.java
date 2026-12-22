package app.opendoist.client.widget;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import androidx.core.content.ContextCompat;
import androidx.core.os.ConfigurationCompat;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;

import app.opendoist.client.R;

/** Fills the widget's list: one row per task. */
public class TaskWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        return new Factory(getApplicationContext(), widgetId);
    }

    static final class Factory implements RemoteViewsFactory {
        private final Context context;
        private final int widgetId;
        private List<WidgetStore.Task> tasks = new ArrayList<>();
        private String list;

        Factory(Context context, int widgetId) {
            this.context = context;
            this.widgetId = widgetId;
        }

        @Override
        public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            list = WidgetStore.list(context, widgetId);
            tasks = WidgetStore.tasks(context, list);
        }

        @Override
        public void onDestroy() {}

        @Override
        public int getCount() {
            return tasks.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= tasks.size()) return null;
            RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_task_row);
            WidgetStore.Task t = tasks.get(position);

            row.setTextViewText(R.id.row_title, t.title);
            row.setImageViewResource(R.id.row_check, checkFor(t.priority));
            row.setContentDescription(R.id.row_check, context.getString(R.string.widget_complete_named, t.title));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                row.setColor(R.id.row_title, "setTextColor", R.color.widget_text);
                row.setColor(R.id.row_meta, "setTextColor", R.color.widget_text_2);
                row.setColor(R.id.row_line, "setBackgroundColor", R.color.widget_text);
            }

            CharSequence meta = meta(t);
            row.setTextViewText(R.id.row_meta, meta);
            row.setViewVisibility(R.id.row_meta, meta.length() > 0 ? View.VISIBLE : View.GONE);

            Intent open = new Intent();
            open.putExtra(WidgetActionActivity.EXTRA_ROW_ACTION, WidgetActionActivity.ROW_OPEN);
            open.putExtra(TaskWidgetProvider.EXTRA_TASK, t.id);
            row.setOnClickFillInIntent(R.id.row_root, open);

            Intent done = new Intent();
            done.putExtra(WidgetActionActivity.EXTRA_ROW_ACTION, WidgetActionActivity.ROW_COMPLETE);
            done.putExtra(TaskWidgetProvider.EXTRA_TASK, t.id);
            row.setOnClickFillInIntent(R.id.row_check, done);
            return row;
        }

        private int checkFor(int priority) {
            switch (priority) {
                case 1:
                    return R.drawable.widget_check_p1;
                case 2:
                    return R.drawable.widget_check_p2;
                case 3:
                    return R.drawable.widget_check_p3;
                default:
                    return R.drawable.widget_check_p4;
            }
        }

        /**
         * "Tomorrow 15:00 ↻ · Work", the date in its due colour. Kept short: the Today list
         * leaves out "Today" (only a time remains), and Inbox tasks show no project name.
         * Empty when nothing is left, so the row is a single line.
         */
        private CharSequence meta(WidgetStore.Task t) {
            SpannableStringBuilder b = new SpannableStringBuilder();
            if (t.dueDate != null) {
                Due due = due(context, t.dueDate, t.dueTime);
                String label = due.label;
                if (WidgetStore.LIST_TODAY.equals(list) && due.today) label = t.dueTime != null ? t.dueTime : "";
                if (t.recurring) label = label.isEmpty() ? "↻" : label + " ↻";
                b.append(label);
                if (b.length() > 0) {
                    b.setSpan(new ForegroundColorSpan(ContextCompat.getColor(context, due.color)), 0, b.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                }
            }
            boolean projectList = list != null && list.startsWith(WidgetStore.LIST_PROJECT);
            WidgetStore.Project p = projectList || t.projectId == null ? null : WidgetStore.project(context, t.projectId);
            if (p != null) {
                if (b.length() > 0) b.append("  ·  ");
                b.append(p.name);
            }
            return b;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position < tasks.size() ? tasks.get(position).id.hashCode() : position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }

    // ---- dates, as the app shows them ---------------------------------------

    static final class Due {
        final String label;
        final int color;
        final boolean today;

        Due(String label, int color, boolean today) {
            this.label = label;
            this.color = color;
            this.today = today;
        }
    }

    static Due due(Context context, String date, String time) {
        SimpleDateFormat ymd = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        Date d;
        try {
            d = ymd.parse(date);
        } catch (ParseException e) {
            return new Due(date, R.color.widget_due_later, false);
        }
        Calendar today = Calendar.getInstance();
        Calendar day = Calendar.getInstance();
        day.setTime(d);
        int diff = daysBetween(today, day);
        Locale locale = ConfigurationCompat.getLocales(context.getResources().getConfiguration()).get(0);
        if (locale == null) locale = Locale.getDefault();

        String label;
        int color;
        if (diff == 0) {
            label = context.getString(R.string.widget_list_today);
            color = R.color.widget_due_today;
            if (time != null) {
                String now = new SimpleDateFormat("HH:mm", Locale.US).format(today.getTime());
                if (time.compareTo(now) < 0) color = R.color.widget_due_overdue;
            }
        } else if (diff == 1) {
            label = context.getString(R.string.widget_tomorrow);
            color = R.color.widget_due_tomorrow;
        } else if (diff == -1) {
            label = context.getString(R.string.widget_yesterday);
            color = R.color.widget_due_overdue;
        } else if (diff < 0) {
            label = new SimpleDateFormat("d MMM", locale).format(d);
            color = R.color.widget_due_overdue;
        } else if (diff < 7) {
            label = new SimpleDateFormat("EEEE", locale).format(d);
            color = R.color.widget_due_week;
        } else {
            label = new SimpleDateFormat(day.get(Calendar.YEAR) == today.get(Calendar.YEAR) ? "d MMM" : "d MMM yyyy", locale).format(d);
            color = R.color.widget_due_later;
        }
        if (time != null) label = label + " " + time;
        return new Due(label, color, diff == 0);
    }

    private static int daysBetween(Calendar from, Calendar to) {
        Calendar a = (Calendar) from.clone();
        Calendar b = (Calendar) to.clone();
        for (Calendar c : new Calendar[] {a, b}) {
            c.set(Calendar.HOUR_OF_DAY, 12); // noon: daylight-saving changes cannot shift the day count
            c.set(Calendar.MINUTE, 0);
            c.set(Calendar.SECOND, 0);
            c.set(Calendar.MILLISECOND, 0);
        }
        return Math.round((b.getTimeInMillis() - a.getTimeInMillis()) / 86_400_000f);
    }
}
