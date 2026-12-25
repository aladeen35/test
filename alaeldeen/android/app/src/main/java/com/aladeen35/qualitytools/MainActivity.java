package com.aladeen35.qualitytools;

import android.content.Context;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.BridgeActivity;

/**
 * Capacitor activity plus a small print bridge: Android's WebView ignores window.print(),
 * so the web app calls AndroidPrint.printPage() (print what is on screen, using the print CSS)
 * or AndroidPrint.printHtml() (print a separate document, e.g. labels at their physical size).
 * Both open the system print dialog, which also offers "Save as PDF".
 */
public class MainActivity extends BridgeActivity {

    private int userTextZoom = 100; // the size chosen inside the app, in percent
    private WebView printView; // kept alive until its print job is done

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getBridge().getWebView().addJavascriptInterface(new PrintBridge(), "AndroidPrint");
        getBridge().getWebView().addJavascriptInterface(new AppBridge(), "AndroidApp");
        applyTextZoom();
    }

    /** Text follows the phone's own font size, multiplied by the size chosen in the app's settings. */
    private void applyTextZoom() {
        float system = getResources().getConfiguration().fontScale;
        int zoom = Math.round(userTextZoom * system);
        getBridge().getWebView().getSettings().setTextZoom(Math.max(80, Math.min(200, zoom)));
    }

    private class AppBridge {
        @JavascriptInterface
        public void setTextZoom(final int percent) {
            runOnUiThread(() -> { userTextZoom = percent; applyTextZoom(); });
        }
    }

    private void startPrint(WebView source, String title, boolean notifyPage) {
        PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
        String name = (title == null || title.isEmpty()) ? getString(R.string.app_name) : title;
        final PrintDocumentAdapter inner = source.createPrintDocumentAdapter(name);
        PrintDocumentAdapter adapter = new PrintDocumentAdapter() {
            @Override public void onStart() { inner.onStart(); }
            @Override public void onLayout(PrintAttributes o, PrintAttributes n, CancellationSignal c, LayoutResultCallback cb, Bundle e) { inner.onLayout(o, n, c, cb, e); }
            @Override public void onWrite(PageRange[] p, ParcelFileDescriptor d, CancellationSignal c, WriteResultCallback cb) { inner.onWrite(p, d, c, cb); }
            @Override public void onFinish() {
                inner.onFinish();
                printView = null;
                if (notifyPage) {
                    WebView page = getBridge().getWebView();
                    page.post(() -> page.evaluateJavascript("window.__printDone && window.__printDone()", null));
                }
            }
        };
        pm.print(name, adapter, new PrintAttributes.Builder().build());
    }

    private class PrintBridge {
        @JavascriptInterface
        public void printPage(final String title) {
            runOnUiThread(() -> startPrint(getBridge().getWebView(), title, true));
        }

        @JavascriptInterface
        public void printHtml(final String html, final String title) {
            runOnUiThread(() -> {
                WebView view = new WebView(MainActivity.this);
                view.getSettings().setJavaScriptEnabled(false);
                view.setWebViewClient(new WebViewClient() {
                    @Override public void onPageFinished(WebView v, String url) { startPrint(v, title, false); }
                });
                printView = view;
                view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            });
        }
    }
}
