package app.opendoist.client.widget;

import static org.junit.Assert.assertEquals;

import androidx.test.ext.junit.runners.AndroidJUnit4;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.Calendar;
import java.util.TimeZone;

@RunWith(AndroidJUnit4.class)
public class ReminderSchedulerTest {
    @Test
    public void timedTasksFollowLocalClockAndLeadTime() throws Exception {
        JSONObject due = new JSONObject().put("date", "2027-05-02").put("time", "00:05");
        JSONObject task = new JSONObject().put("id", "tmp:local").put("due", due);
        Calendar expected = Calendar.getInstance();
        expected.clear();
        expected.set(2027, Calendar.MAY, 1, 23, 50);
        assertEquals(expected.getTimeInMillis(), ReminderScheduler.automaticTime(task, 15));
        due.put("time", "01:05");
        expected.add(Calendar.HOUR_OF_DAY, 1);
        assertEquals(expected.getTimeInMillis(), ReminderScheduler.automaticTime(task, 15));
        assertEquals(0, ReminderScheduler.automaticTime(task, -1));
    }

    @Test
    public void onlyOpenTimedTasksGetAutomaticReminders() throws Exception {
        JSONObject due = new JSONObject().put("date", "2027-05-02");
        JSONObject task = new JSONObject().put("due", due);
        assertEquals(0, ReminderScheduler.automaticTime(task, 0));
        due.put("time", "10:30");
        for (String key : new String[]{"completed_at", "deleted_at"}) {
            task.put(key, 1L);
            assertEquals(0, ReminderScheduler.automaticTime(task, 0));
            task.remove(key);
        }
        assertEquals(0, ReminderScheduler.automaticTime(task.put("skipped", true), 0));
    }

    @Test
    public void zonedRemindersAndRemovedDates() throws Exception {
        JSONObject due = new JSONObject().put("date", "2027-05-02").put("time", "10:00").put("tz", "Asia/Colombo");
        JSONObject task = new JSONObject().put("due", due);
        JSONObject reminder = new JSONObject().put("kind", "relative").put("fire_at", 12345L);
        Calendar expected = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        expected.clear();
        expected.set(2027, Calendar.MAY, 2, 4, 30);
        assertEquals(expected.getTimeInMillis(), ReminderScheduler.automaticTime(task, 0));
        assertEquals(expected.getTimeInMillis(), ReminderScheduler.fireAt(reminder, task));
        task.remove("due");
        assertEquals(0, ReminderScheduler.fireAt(reminder, task));
        assertEquals(0, ReminderScheduler.fireAt(reminder.put("kind", "deadline"), task));
        assertEquals(12345L, ReminderScheduler.fireAt(reminder.put("kind", "absolute"), task));
    }
}
