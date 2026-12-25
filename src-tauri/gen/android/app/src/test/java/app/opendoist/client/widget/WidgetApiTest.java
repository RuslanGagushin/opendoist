package app.opendoist.client.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;

import androidx.test.ext.junit.runners.AndroidJUnit4;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RuntimeEnvironment;

import java.net.ServerSocket;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@RunWith(AndroidJUnit4.class)
public class WidgetApiTest {
    private Context c;

    @Before
    public void setUp() {
        c = RuntimeEnvironment.getApplication();
        WidgetStore.clear(c);
    }

    @After
    public void tearDown() {
        WidgetApi.onCompletions = null;
        WidgetStore.clear(c);
    }

    @Test
    public void aCompletionThatCannotBeSentIsHandedToTheApp() throws Exception {
        int port;
        try (ServerSocket s = new ServerSocket(0)) {
            port = s.getLocalPort(); // closed again: nothing answers there
        }
        WidgetStore.setAccount(c, "http://127.0.0.1:" + port, "ot_secret", false);
        WidgetStore.setData(c, "[{\"id\":\"a\",\"title\":\"A\"}]", "[]");
        List<Boolean> claimable = new ArrayList<>();
        WidgetApi.onCompletions = () -> claimable.add(WidgetStore.claim(c, "a"));
        WidgetApi.completeNow(c, "a");
        assertEquals("told once, when the app can take it over", Collections.singletonList(true), claimable);
        assertTrue(WidgetStore.pending(c).contains("a"));
    }
}
