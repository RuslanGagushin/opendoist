package app.opendoist.client.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;

import androidx.test.ext.junit.runners.AndroidJUnit4;

import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.shadows.ShadowAlarmManager;

import java.net.ServerSocket;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.atomic.AtomicInteger;

/** Reminders whose alarm was lost: the phone was off, the app updated, the clock changed. */
@RunWith(AndroidJUnit4.class)
public class ReminderCatchUpTest {
    private static final String TASK = "{\"id\":\"a\",\"title\":\"A\"}";
    private static final long MINUTE = 60_000;
    private static final long HOUR = 60 * MINUTE;

    private Context c;
    private AlarmManager am;
    private String server;
    private TimeZone zone;

    @Before
    public void setUp() throws Exception {
        zone = TimeZone.getDefault();
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        c = RuntimeEnvironment.getApplication();
        am = c.getSystemService(AlarmManager.class);
        WidgetStore.clear(c);
        int port;
        try (ServerSocket s = new ServerSocket(0)) {
            port = s.getLocalPort(); // closed again: completions stay pending
        }
        server = "http://127.0.0.1:" + port;
        signIn();
    }

    @After
    public void tearDown() {
        notifications().cancelAll();
        WidgetStore.clear(c);
        TimeZone.setDefault(zone);
        ReminderScheduler.skew = 0;
    }

    private void signIn() {
        WidgetStore.setAccount(c, server, "ot_secret", false);
    }

    private void stored(String tasks, String reminders) {
        WidgetStore.setData(c, "[" + tasks + "]", "[]");
        WidgetStore.setReminders(c, "[" + reminders + "]");
        ReminderScheduler.reschedule(c);
    }

    private static String at(String id, long when) {
        return "{\"id\":\"" + id + "\",\"task_id\":\"a\",\"fire_at\":" + when + "}";
    }

    private static String dueTask(long when) {
        String[] p = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(new Date(when)).split(" ");
        return "{\"id\":\"a\",\"title\":\"A\",\"due\":{\"date\":\"" + p[0] + "\",\"time\":\"" + p[1] + "\"}}";
    }

    private static long minute(long ahead) {
        return (ReminderScheduler.clock() + ahead) / MINUTE * MINUTE;
    }

    private static void pass(long ms) {
        ReminderScheduler.skew += ms;
    }

    private NotificationManager notifications() {
        return c.getSystemService(NotificationManager.class);
    }

    private List<Notification> shown() {
        return shadowOf(notifications()).getAllNotifications();
    }

    /** Alarms of reminders, not the hourly refresh. */
    private List<ShadowAlarmManager.ScheduledAlarm> alarms() {
        List<ShadowAlarmManager.ScheduledAlarm> out = new ArrayList<>();
        for (ShadowAlarmManager.ScheduledAlarm a : shadowOf(am).getScheduledAlarms()) {
            Intent i = shadowOf(a.operation).getSavedIntent();
            if (ReminderReceiver.ACTION_FIRE.equals(i.getAction())) out.add(a);
        }
        return out;
    }

    /** The phone is switched off: Android forgets every alarm; time goes by; it starts again. */
    private void restart(long after) {
        forgetAlarms();
        pass(after);
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED));
    }

    private void forgetAlarms() {
        for (ShadowAlarmManager.ScheduledAlarm a : new ArrayList<>(shadowOf(am).getScheduledAlarms())) am.cancel(a.operation);
    }

    private void deliver(Intent i) {
        new ReminderReceiver().onReceive(c, i);
    }

    private Intent alarm() {
        assertEquals(1, alarms().size());
        return new Intent(shadowOf(alarms().get(0).operation).getSavedIntent());
    }

    /** The one alarm goes off. */
    private void fire() {
        Intent i = alarm();
        forgetAlarms();
        deliver(i);
    }

    /** A button's work goes on in a thread of its own: wait, or it reaches into the next step. */
    private void press(Notification n, int button) {
        deliver(shadowOf(n.actions[button].actionIntent).getSavedIntent());
        for (Thread t : Thread.getAllStackTraces().keySet()) {
            if (!t.getName().equals("opendoist-reminder")) continue;
            try {
                t.join(10_000);
            } catch (InterruptedException e) {
                throw new AssertionError(e);
            }
        }
    }

    private void swipe() {
        notifications().cancelAll();
    }

    private void assertNothingMore() {
        swipe();
        ReminderScheduler.reschedule(c);
        restart(MINUTE);
        assertEquals(0, shown().size());
    }

    @Test
    public void aMissedReminderComesOnceWithItsOwnTime() {
        long when = minute(HOUR);
        stored(TASK, at("r", when));
        restart(3 * HOUR);
        assertEquals(1, shown().size());
        assertEquals(when, shown().get(0).when);
        assertNothingMore();
    }

    @Test
    public void aMissedRelativeReminderComes() {
        long due = minute(2 * HOUR);
        stored(dueTask(due), "{\"id\":\"r\",\"task_id\":\"a\",\"kind\":\"relative\",\"offset_minutes\":-60}");
        WidgetStore.setAlarmOptions(c, -1, null);
        ReminderScheduler.reschedule(c);
        restart(3 * HOUR);
        assertEquals(1, shown().size());
        assertEquals(due - HOUR, shown().get(0).when);
    }

    @Test
    public void aMissedAutomaticReminderComesOnce() {
        long when = minute(HOUR);
        stored(dueTask(when), "");
        restart(2 * HOUR);
        assertEquals(1, shown().size());
        assertEquals(when, shown().get(0).when);
        assertNothingMore();
    }

    @Test
    public void aManualAndAnAutomaticOneOfTheSameMinuteComeAsOne() {
        long when = minute(HOUR);
        stored(dueTask(when), at("r", when));
        assertEquals(1, alarms().size());
        restart(2 * HOUR);
        assertEquals(1, shown().size());
        assertNothingMore();
    }

    @Test
    public void olderThanSixHoursIsLeftAlone() {
        stored(dueTask(minute(2 * HOUR)), at("r", minute(HOUR)));
        restart(9 * HOUR);
        assertEquals(0, shown().size());
    }

    @Test
    public void whatThisPhoneNeverSetDoesNotCome() {
        // The first start after the update: ids were recorded before, but no times.
        WidgetStore.setScheduled(c, java.util.Collections.singleton("r"));
        stored(dueTask(minute(-2 * HOUR)), at("r", minute(-3 * HOUR)));
        assertEquals(0, shown().size());
        // Created, or come from the server, with its time already past.
        stored(TASK, at("r", minute(HOUR)) + "," + at("new", minute(-MINUTE)));
        assertEquals(0, shown().size());
        restart(MINUTE);
        assertEquals(0, shown().size());
    }

    @Test
    public void signingOutForgetsAndSigningInShowsNothingOld() {
        String reminders = at("r", minute(HOUR));
        stored(TASK, reminders);
        WidgetStore.clear(c);
        ReminderScheduler.reschedule(c);
        assertEquals(0, alarms().size());
        pass(2 * HOUR);
        signIn();
        stored(TASK, reminders);
        assertEquals(0, shown().size());
        assertEquals(0, ReminderLedger.armed(c).length());
        assertTrue(ReminderLedger.snoozes(c).isEmpty());
    }

    @Test
    public void aReminderTheAlarmShowedIsNotShownAgain() {
        stored(TASK, at("r", minute(HOUR)));
        Intent alarm = alarm();
        pass(2 * HOUR);
        deliver(alarm);
        assertEquals(1, shown().size());
        assertNothingMore();
        deliver(alarm);
        assertEquals(0, shown().size());
    }

    @Test
    public void anAlarmStillOnItsWayAddsNoSecondOne() {
        stored(TASK, at("r", minute(HOUR)));
        Intent late = alarm();
        pass(HOUR + 5 * MINUTE);
        ReminderScheduler.reschedule(c);
        assertEquals(1, shown().size());
        swipe();
        deliver(late);
        ReminderScheduler.reschedule(c);
        assertEquals(0, shown().size());
    }

    @Test
    public void doneDismissAndSnoozeLeaveNothingToCatchUp() {
        for (int button = 0; button < 3; button++) {
            WidgetStore.clear(c);
            signIn();
            swipe();
            stored(TASK, at("r", minute(HOUR)));
            restart(2 * HOUR);
            assertEquals(1, shown().size());
            press(shown().get(0), button);
            swipe();
            ReminderScheduler.reschedule(c);
            assertEquals("button " + button, 0, shown().size());
        }
    }

    @Test
    public void aTaskMovedToANewTimeRemindsAgain() {
        stored(dueTask(minute(HOUR)), "");
        restart(2 * HOUR);
        assertEquals(1, shown().size());
        swipe();
        long next = minute(HOUR);
        stored(dueTask(next), "");
        restart(2 * HOUR);
        assertEquals(1, shown().size());
        assertEquals(next, shown().get(0).when);
    }

    @Test
    public void finishedDeletedOrDismissedMeanwhileDoesNotCome() {
        String reminder = at("r", minute(HOUR));
        stored(TASK, reminder);
        forgetAlarms();
        pass(2 * HOUR);
        stored(TASK.replace("}", ",\"completed_at\":1}"), reminder);
        stored(TASK, reminder.replace("}", ",\"dismissed_at\":1}"));
        assertEquals(0, shown().size());
    }

    @Test
    public void anAppUpdateOrAClockSetForwardCatchesUpToo() {
        for (String action : new String[]{Intent.ACTION_MY_PACKAGE_REPLACED, Intent.ACTION_TIME_CHANGED}) {
            swipe();
            stored(TASK, at(action, minute(HOUR)));
            forgetAlarms();
            pass(2 * HOUR);
            new BootReceiver().onReceive(c, new Intent(action));
            assertEquals(action, 1, shown().size());
        }
    }

    @Test
    public void aTimeZoneChangeNeitherLosesNorRepeats() {
        stored(dueTask(minute(HOUR)), "");
        forgetAlarms();
        TimeZone.setDefault(TimeZone.getTimeZone("GMT+03:00")); // the due time is now two hours ago
        ReminderScheduler.reschedule(c);
        assertEquals(1, shown().size());
        swipe();
        TimeZone.setDefault(TimeZone.getTimeZone("UTC")); // and ahead again
        ReminderScheduler.reschedule(c);
        assertEquals(0, alarms().size());
        assertEquals(0, shown().size());
    }

    @Test
    public void manyRunsAtOnceShowItOnce() throws Exception {
        stored(TASK, at("r", minute(HOUR)));
        Intent late = alarm();
        pass(2 * HOUR);
        AtomicInteger claims = new AtomicInteger();
        List<Thread> threads = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            threads.add(new Thread(() -> {
                if (ReminderLedger.claim(c, "x", "at 1", ReminderScheduler.clock())) claims.incrementAndGet();
                ReminderScheduler.reschedule(c);
            }));
        }
        for (Thread t : threads) t.start();
        for (Thread t : threads) t.join();
        assertEquals(1, claims.get());
        assertEquals(1, shown().size());
        swipe();
        deliver(late);
        assertEquals(0, shown().size());
    }

    @Test
    public void oldMarksAreDropped() {
        assertTrue(ReminderLedger.claim(c, "old", "k", ReminderScheduler.clock()));
        pass(ReminderLedger.KEEP_SHOWN_MS + HOUR);
        assertTrue(ReminderLedger.claim(c, "new", "k", ReminderScheduler.clock()));
        assertFalse(ReminderLedger.wasShown(c, "old", "k"));
        assertTrue(ReminderLedger.wasShown(c, "new", "k"));
    }

    /** A reminder shown and snoozed: the alarm for ten minutes later is set. */
    private void snoozed() {
        stored(TASK, at("r", minute(MINUTE)));
        pass(2 * MINUTE);
        fire();
        press(shown().get(0), 1);
        swipe();
    }

    @Test
    public void aSnoozeStillAheadSurvivesARestartAndOrdinaryRuns() {
        snoozed();
        ReminderScheduler.reschedule(c);
        ReminderScheduler.reschedule(c);
        assertEquals(1, alarms().size());
        restart(MINUTE);
        assertEquals(0, shown().size());
        Intent again = alarm();
        pass(10 * MINUTE);
        deliver(again);
        assertEquals(1, shown().size());
        assertNothingMore();
    }

    @Test
    public void aMissedSnoozeComesOnce() {
        snoozed();
        Intent late = alarm();
        restart(HOUR);
        assertEquals(1, shown().size());
        swipe();
        deliver(late);
        assertEquals(0, shown().size());
        assertNothingMore();
    }

    @Test
    public void aSnoozeCanBeSnoozedAgain() {
        snoozed();
        restart(HOUR);
        press(shown().get(0), 1);
        swipe();
        restart(HOUR);
        assertEquals(1, shown().size());
    }

    @Test
    public void aSnoozeTooOldOrNoLongerWantedDoesNotCome() {
        snoozed();
        restart(7 * HOUR);
        assertEquals(0, shown().size());
        assertTrue(ReminderLedger.snoozes(c).isEmpty());

        snoozed();
        forgetAlarms();
        pass(HOUR);
        stored(TASK.replace("}", ",\"completed_at\":1}"), at("r", 1));
        assertEquals(0, shown().size());
    }

    @Test
    public void aSnoozedRepetitionGoneByDoesNotCome() throws Exception {
        String task = new JSONObject(dueTask(minute(MINUTE))).put("recurrence", "every day").toString();
        stored(task, "");
        pass(2 * MINUTE);
        fire();
        press(shown().get(0), 1);
        assertNotNull(alarm());
        swipe();
        forgetAlarms();
        pass(HOUR);
        stored(new JSONObject(dueTask(minute(24 * HOUR))).put("recurrence", "every day").toString(), "");
        assertEquals(0, shown().size());
    }
}
