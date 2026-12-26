package app.opendoist.client.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import android.content.Context;

import androidx.test.ext.junit.runners.AndroidJUnit4;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RuntimeEnvironment;

import java.util.Calendar;
import java.util.stream.Collectors;

@RunWith(AndroidJUnit4.class)
public class WidgetStoreTest {
    private Context c;

    @Before
    public void setUp() {
        c = RuntimeEnvironment.getApplication();
        WidgetStore.clear(c);
    }

    private String ids(String list) {
        return WidgetStore.tasks(c, list).stream().map(t -> t.id).collect(Collectors.joining(","));
    }

    @Test
    public void tasksOfArchivedProjectsStayOutOfTheWidget() {
        String due = "\"due\":{\"date\":\"" + WidgetStore.ymd(Calendar.getInstance()) + "\"}";
        WidgetStore.setData(c,
                "[{\"id\":\"a\",\"project_id\":\"open\"," + due + "},{\"id\":\"b\",\"project_id\":\"old\"," + due + "},{\"id\":\"c\",\"project_id\":null," + due + "}]",
                "[{\"id\":\"open\",\"name\":\"Open\"},{\"id\":\"old\",\"name\":\"Old\",\"archived\":true}]");
        assertEquals("a,c", ids(WidgetStore.LIST_TODAY));
        assertEquals("a,c", ids(WidgetStore.LIST_UPCOMING));
        assertEquals("c", ids(WidgetStore.LIST_INBOX));
    }

    @Test
    public void subTasksOfARepeatingTaskStayOpenAtAnyDepth() {
        WidgetStore.setData(c,
                "[{\"id\":\"p\"},{\"id\":\"r\",\"parent_id\":\"p\",\"recurrence\":\"every day\"},{\"id\":\"g\",\"parent_id\":\"r\"},"
                        + "{\"id\":\"s\",\"parent_id\":\"p\",\"recurrence\":null},{\"id\":\"t\",\"parent_id\":\"s\"}]",
                "[]");
        assertEquals("p,r,s,t", WidgetStore.withOpenSubtasks(c, "p").stream().sorted().collect(Collectors.joining(",")));
        assertEquals("r", String.join(",", WidgetStore.withOpenSubtasks(c, "r")));
    }

    // Robolectric has no AndroidKeyStore: this is the path of a device whose Keystore fails.
    @Test
    public void withoutAKeystoreTheTokenIsStillKept() {
        assertNull(TokenVault.seal("ot_secret"));
        WidgetStore.setAccount(c, "https://todo.example", "ot_secret", false);
        assertEquals("ot_secret", WidgetStore.token(c));
        WidgetStore.setAccount(c, "https://todo.example", "ot_other", false);
        assertEquals("ot_other", WidgetStore.token(c));
        WidgetStore.clear(c);
        assertNull(WidgetStore.token(c));
    }

    @Test
    public void aTokenThatCannotBeDecryptedCountsAsSignedOut() {
        assertNull(TokenVault.open("v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"));
    }
}
