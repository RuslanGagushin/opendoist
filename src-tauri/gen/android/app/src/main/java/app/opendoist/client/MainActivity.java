package app.opendoist.client;

import android.os.Build;
import android.view.ViewGroup.MarginLayoutParams;
import android.webkit.WebView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

/** The window; what it shows is started by Rust (src-tauri/src/lib.rs). */
public class MainActivity extends TauriActivity {
    @Override
    public void onWebViewCreate(WebView webView) {
        super.onWebViewCreate(webView);

        // Text sizes are fixed in the app's own type scale: the system font size does not
        // zoom the WebView.
        webView.getSettings().setTextZoom(100);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            // Android 15+ lays out edge-to-edge. Resize the WebView above the IME
            // as well as keeping it clear of the system bars and display cutout.
            ViewCompat.setOnApplyWindowInsetsListener(webView, (view, windowInsets) -> {
                Insets insets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
                MarginLayoutParams margins = (MarginLayoutParams) view.getLayoutParams();
                if (margins != null && (margins.leftMargin != insets.left || margins.topMargin != insets.top
                    || margins.rightMargin != insets.right || margins.bottomMargin != insets.bottom)) {
                    margins.setMargins(insets.left, insets.top, insets.right, insets.bottom);
                    view.setLayoutParams(margins);
                }
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(webView);
        }
    }
}
