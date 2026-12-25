package app.opendoist.client.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;

import androidx.test.ext.junit.runners.AndroidJUnit4;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.shadows.ShadowAlarmManager;

import java.net.ServerSocket;
import java.util.List;

@RunWith(AndroidJUnit4.class)
public class ReminderReceiverTest {
    private static final String TASK = "{\"id\":\"a\",\"title\":\"A\"}";
    private static final String REPEATING =
            "{\"id\":\"a\",\"title\":\"A\",\"recurrence\":\"every day\",\"due\":{\"date\":\"2027-05-02\"}}";
    private static final String MOVED_ON = REPEATING.replace("05-02", "05-03");
    private static final String REMINDER = "{\"id\":\"r\",\"task_id\":\"a\"}";

    private Context c;

    @Before
    public void setUp() throws Exception {
        c = RuntimeEnvironment.getApplication();
        WidgetStore.clear(c);
        int port;
        try (ServerSocket s = new ServerSocket(0)) {
            port = s.getLocalPort(); // closed again: completions stay pending
        }
        WidgetStore.setAccount(c, "http://127.0.0.1:" + port, "ot_secret", false);
        stored(TASK, REMINDER);
    }

    @After
    public void tearDown() {
        notifications().cancelAll();
        WidgetStore.clear(c);
    }

    private void stored(String tasks, String reminders) {
        WidgetStore.setData(c, "[" + tasks + "]", "[]");
        WidgetStore.setReminders(c, "[" + reminders + "]");
    }

    private NotificationManager notifications() {
        return c.getSystemService(NotificationManager.class);
    }

    private Intent intent(String action, String reminderId, String taskId) {
        return new Intent(c, ReminderReceiver.class)
                .setAction(action)
                .putExtra(ReminderReceiver.EXTRA_REMINDER, reminderId)
                .putExtra(TaskWidgetProvider.EXTRA_TASK, taskId)
                .putExtra(ReminderReceiver.EXTRA_TITLE, "A");
    }

    private Notification fire(Intent i) {
        notifications().cancelAll();
        new ReminderReceiver().onReceive(c, i);
        List<Notification> all = shadowOf(notifications()).getAllNotifications();
        return all.isEmpty() ? null : all.get(0);
    }

    private Notification fire(String reminderId, String taskId) {
        return fire(intent(ReminderReceiver.ACTION_FIRE, reminderId, taskId));
    }

    private static Intent button(Notification n, int index) {
        return shadowOf(n.actions[index].actionIntent).getSavedIntent();
    }

    /** Presses Snooze and returns what the alarm will deliver. */
    private Intent snooze(Notification n) {
        new ReminderReceiver().onReceive(c, button(n, n.actions.length - 2));
        ShadowAlarmManager alarms = shadowOf(c.getSystemService(AlarmManager.class));
        ShadowAlarmManager.ScheduledAlarm alarm = alarms.getNextScheduledAlarm();
        assertNotNull(alarm);
        return shadowOf(alarm.operation).getSavedIntent();
    }

    private static String shown(Intent done) {
        return done.getStringExtra(ReminderReceiver.EXTRA_OCCURRENCE);
    }

    @Test
    public void doneCarriesTheDateShownAndIsUpdatedWithTheNextOne() {
        stored(REPEATING, REMINDER);
        Notification first = fire("r", "a");
        assertEquals("2027-05-02", shown(button(first, 0)));
        stored(MOVED_ON, REMINDER);
        assertEquals("2027-05-03", shown(button(fire("r", "a"), 0)));
    }

    @Test
    public void doneInAnOldNotificationLeavesTheNextRepetition() {
        stored(MOVED_ON, REMINDER);
        WidgetApi.completeFromNotification(c, "a", "2027-05-02");
        WidgetApi.completeFromNotification(c, "a", null); // shown before the app's update
        WidgetApi.completeFromNotification(c, "a", ""); // did not repeat then
        assertTrue(WidgetStore.pending(c).isEmpty());
        WidgetApi.completeFromNotification(c, "a", "2027-05-03");
        assertTrue(WidgetStore.pending(c).contains("a"));
        assertEquals("2027-05-03", WidgetStore.occurrence(c, "a"));
    }

    @Test
    public void aMarkStillWaitingMovesToTheDateNowCompleted() {
        stored(REPEATING, REMINDER);
        WidgetApi.completeFromNotification(c, "a", "2027-05-02");
        stored(MOVED_ON, REMINDER);
        WidgetApi.completeFromNotification(c, "a", "2027-05-02");
        assertEquals("2027-05-02", WidgetStore.occurrence(c, "a"));
        WidgetApi.completeFromNotification(c, "a", "2027-05-03");
        assertEquals("2027-05-03", WidgetStore.occurrence(c, "a"));
    }

    @Test
    public void doneWorksAsBeforeForTasksThatDoNotRepeat() {
        assertEquals("", shown(button(fire("r", "a"), 0)));
        WidgetApi.completeFromNotification(c, "a", "");
        assertTrue(WidgetStore.pending(c).contains("a"));
        WidgetStore.finish(c, "a", false);
        WidgetStore.clear(c);
        WidgetStore.setAccount(c, "http://127.0.0.1:1", "ot_secret", false);
        stored(TASK, REMINDER);
        WidgetApi.completeFromNotification(c, "a", null);
        assertTrue(WidgetStore.pending(c).contains("a"));
    }

    @Test
    public void aSnoozedReminderStillComes() {
        Intent alarm = snooze(fire("r", "a"));
        assertNotNull(fire(alarm));
        stored(REPEATING, REMINDER);
        alarm = snooze(fire("r", "a"));
        assertEquals("2027-05-02", shown(alarm));
        assertNotNull(fire(alarm));
    }

    @Test
    public void aSnoozedReminderThatIsNoLongerWantedDoesNotCome() {
        Intent alarm = snooze(fire("r", "a"));
        for (String[] state : new String[][]{
                {TASK.replace("}", ",\"completed_at\":1}"), REMINDER},
                {TASK.replace("}", ",\"deleted_at\":1}"), REMINDER},
                {"", REMINDER},
                {TASK, ""},
                {TASK, REMINDER.replace("}", ",\"deleted_at\":1}")},
                {TASK, REMINDER.replace("}", ",\"dismissed_at\":1}")}}) {
            stored(state[0], state[1]);
            assertNull(state[0] + " " + state[1], fire(alarm));
        }
        stored(TASK, REMINDER);
        WidgetStore.addPending(c, java.util.Collections.singletonList("a"));
        assertNull(fire(alarm));
        WidgetStore.clear(c);
        assertNull(fire(alarm));
    }

    @Test
    public void aSnoozedReminderOfARepetitionGoneByDoesNotCome() {
        stored(REPEATING, REMINDER);
        Intent alarm = snooze(fire("r", "a"));
        stored(MOVED_ON, REMINDER);
        assertNull(fire(alarm));
    }

    @Test
    public void localIdsReplacedByTheServerKeepTheSnooze() {
        stored(TASK, "{\"id\":\"tmp:r\",\"task_id\":\"a\"}");
        Intent alarm = snooze(fire("tmp:r", "a"));
        stored(TASK, REMINDER);
        assertNotNull(fire(alarm));
        stored(TASK, ""); // deleted, not replaced
        assertNull(fire(alarm));

        // The task was local too: its new id cannot be known, so the reminder is shown.
        stored("{\"id\":\"tmp:a\",\"title\":\"A\"}", "{\"id\":\"tmp:r\",\"task_id\":\"tmp:a\"}");
        alarm = snooze(fire("tmp:r", "tmp:a"));
        stored(TASK, REMINDER);
        assertNotNull(fire(alarm));
    }
}
