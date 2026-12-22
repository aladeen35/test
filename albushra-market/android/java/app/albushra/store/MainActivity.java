package app.albushra.store;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.webkit.WebResourceError;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

/** The store UI with a small, origin-locked bridge to the native installer. */
public class MainActivity extends Activity {
    static volatile boolean visible = false;
    static final Installer.Listener LISTENER = new Installer.Listener() { @Override public void event(JSONObject e) { send(e); } };
    private static MainActivity current;
    private static final Handler ui = new Handler(Looper.getMainLooper());

    private WebView web;
    private volatile String pageHost = "";
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest camReq;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        current = this;
        Store.channels(this);
        Store.schedule(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0A1124);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + Store.UA_TAG);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.addJavascriptInterface(new Bridge(), "AlBushraNative");

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return external(r.getUrl()); }
            @Override public void onPageStarted(WebView v, String url, Bitmap f) { pageHost = host(url); }
            @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) { pageHost = host(url); }
            @Override public void onPageFinished(WebView v, String url) { CookieManager.getInstance().flush(); }
            // No network: open the offline library (served from the page's service worker cache).
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame() && !r.getUrl().getPath().startsWith("/offline")) v.loadUrl(Store.ORIGIN + "/offline");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try { startActivityForResult(p.createIntent(), 11); } catch (ActivityNotFoundException e) { fileCb = null; return false; }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest r) {
                if (!Store.HOST.equals(host(r.getOrigin().toString()))) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { r.grant(r.getResources()); return; }
                camReq = r;
                requestPermissions(new String[] { Manifest.permission.CAMERA }, 21);
            }
        });
        web.setDownloadListener((url, ua, cd, mime, len) -> download(url, cd, mime));

        Uri start = getIntent().getData();
        web.loadUrl(start != null ? toStoreUrl(start) : Store.ORIGIN + "/");
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED
                && !Store.prefs(this).getBoolean("asked_notif", false)) {
            Store.prefs(this).edit().putBoolean("asked_notif", true).apply();
            requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 31);
        }
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (i.getData() != null) web.loadUrl(toStoreUrl(i.getData()));
    }
    @Override protected void onResume() { super.onResume(); visible = true; send(event("resume")); }
    @Override protected void onPause() { super.onPause(); visible = false; CookieManager.getInstance().flush(); }
    @Override protected void onDestroy() { if (current == this) current = null; super.onDestroy(); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == 11 && fileCb != null) { fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); fileCb = null; }
        else super.onActivityResult(req, res, data);
    }
    @Override public void onRequestPermissionsResult(int req, String[] p, int[] r) {
        if (req == 21 && camReq != null) {
            if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) camReq.grant(camReq.getResources()); else camReq.deny();
            camReq = null;
        }
    }

    // ------------------------------------------------------------ helpers
    static String host(String url) { try { return Uri.parse(url).getHost(); } catch (Exception e) { return ""; } }
    private String toStoreUrl(Uri u) {
        if ("albushra-store".equals(u.getScheme())) return Store.ORIGIN + "/" + (u.getHost() == null ? "" : u.getHost()) + (u.getPath() == null ? "" : u.getPath());
        return Store.HOST.equals(u.getHost()) ? u.toString() : Store.ORIGIN + "/";
    }
    /** Store pages stay in the app; anything else (WhatsApp, other sites) opens outside. */
    private boolean external(Uri u) {
        String scheme = u.getScheme();
        if ("https".equals(scheme) && Store.HOST.equals(u.getHost())) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignore) {}
        return true;
    }
    private void download(String url, String cd, String mime) {
        if (!Store.HOST.equals(host(url))) { external(Uri.parse(url)); return; }
        try {
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            String name = URLUtil.guessFileName(url, cd, mime);
            r.setMimeType(mime);
            r.addRequestHeader("user-agent", "Android" + Store.UA_TAG);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
            send(event("toast").put("message", "بدأ التنزيل: " + name));
        } catch (Exception e) {
            external(Uri.parse(url));
        }
    }

    static JSONObject event(String type) {
        JSONObject o = new JSONObject();
        try { o.put("type", type); } catch (Exception ignore) {}
        return o;
    }
    /** Deliver an event to the page: window.__bmNative(evt). */
    static void send(final JSONObject e) {
        ui.post(() -> {
            MainActivity a = current;
            if (a == null || a.web == null) return;
            a.web.evaluateJavascript("window.__bmNative&&window.__bmNative(" + JSONObject.quote(e.toString()) + ")", null);
        });
    }

    // ------------------------------------------------------------ the bridge (store pages only)
    final class Bridge {
        private boolean ok() { return Store.HOST.equals(pageHost); }

        @JavascriptInterface public String version() {
            try { return new JSONObject().put("versionName", BuildInfo.VERSION_NAME).put("versionCode", BuildInfo.VERSION_CODE).put("sdk", Build.VERSION.SDK_INT).put("package", getPackageName()).toString(); }
            catch (Exception e) { return "{}"; }
        }
        @JavascriptInterface public String appInfo(String pkg) { return ok() && pkg != null ? Store.describe(MainActivity.this, pkg).toString() : "{}"; }
        @JavascriptInterface public String installedOf(String packagesJson) {
            if (!ok()) return "[]";
            try { return Store.installedOf(MainActivity.this, new JSONArray(packagesJson)).toString(); } catch (Exception e) { return "[]"; }
        }
        @JavascriptInterface public boolean canInstall() {
            return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
        }
        @JavascriptInterface public void openInstallSettings() {
            if (!ok() || Build.VERSION.SDK_INT < 26) return;
            ui.post(new Runnable() { @Override public void run() { try { startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); } catch (Exception ignore) {} } });
        }
        @JavascriptInterface public boolean busy(String pkg) { return Installer.busy(pkg); }
        @JavascriptInterface public void install(String json) {
            if (!ok()) return;
            try {
                JSONObject o = new JSONObject(json);
                Installer.Job j = new Installer.Job();
                j.url = o.getString("url"); j.sha256 = o.getString("sha256"); j.cert = o.getString("cert");
                j.pkg = o.getString("package"); j.title = o.optString("title", j.pkg); j.versionCode = o.optLong("versionCode");
                Installer.start(MainActivity.this, j, MainActivity.LISTENER);
            } catch (Exception e) {
                try { send(event("error").put("message", "طلب تثبيت غير صالح")); } catch (Exception ignore) {}
            }
        }
        @JavascriptInterface public boolean open(String pkg) {
            if (!ok()) return false;
            Intent i = getPackageManager().getLaunchIntentForPackage(pkg);
            if (i == null) return false;
            startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return true;
        }
        @JavascriptInterface public void uninstall(String pkg) {
            if (!ok()) return;
            ui.post(new Runnable() { @Override public void run() { try { startActivity(new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + pkg))); } catch (Exception ignore) {} } });
        }
        @JavascriptInterface public boolean getAutoUpdate() { return Store.prefs(MainActivity.this).getBoolean("auto_update", true); }
        @JavascriptInterface public void setAutoUpdate(boolean on) { if (ok()) Store.prefs(MainActivity.this).edit().putBoolean("auto_update", on).apply(); }
        @JavascriptInterface public boolean getWifiOnly() { return Store.prefs(MainActivity.this).getBoolean("wifi_only", true); }
        @JavascriptInterface public void setWifiOnly(boolean on) { if (ok()) Store.prefs(MainActivity.this).edit().putBoolean("wifi_only", on).apply(); }
        @JavascriptInterface public boolean notificationsAllowed() {
            return Build.VERSION.SDK_INT < 33 || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
        }
        @JavascriptInterface public void askNotifications() {
            if (!ok()) return;
            ui.post(new Runnable() { @Override public void run() {
                if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 31);
                else try { startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); } catch (Exception ignore) {}
            } });
        }
        @JavascriptInterface public void checkNow() { if (ok()) UpdateJob.runAsync(getApplicationContext(), true); }
        /** Short, meaningful vibrations: light (tap), success, error. */
        @JavascriptInterface public void haptic(String kind) {
            if (!ok()) return;
            try {
                Vibrator vb = (Vibrator) getSystemService(VIBRATOR_SERVICE);
                if (vb == null || !vb.hasVibrator()) return;
                if (Build.VERSION.SDK_INT >= 29) vb.vibrate(VibrationEffect.createPredefined("success".equals(kind) ? VibrationEffect.EFFECT_DOUBLE_CLICK : "error".equals(kind) ? VibrationEffect.EFFECT_HEAVY_CLICK : VibrationEffect.EFFECT_TICK));
                else vb.vibrate(VibrationEffect.createOneShot("success".equals(kind) ? 30 : 12, VibrationEffect.DEFAULT_AMPLITUDE));
            } catch (Exception ignore) {}
        }
        /** The Android share sheet (WhatsApp, Telegram…) for store links. */
        @JavascriptInterface public void share(final String title, final String text, final String url) {
            if (!ok() || url == null || !url.startsWith(Store.ORIGIN)) return;
            ui.post(new Runnable() { @Override public void run() {
                Intent s = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, (text == null || text.isEmpty() ? "" : text + "\n") + url);
                try { startActivity(Intent.createChooser(s, title == null || title.isEmpty() ? "مشاركة" : title)); } catch (Exception ignore) {}
            } });
        }
        /** Status and navigation bars follow the page theme (day / night). */
        @JavascriptInterface public void setDark(final boolean dark) {
            if (!ok()) return;
            ui.post(new Runnable() { @Override public void run() {
                int c = dark ? 0xFF0D0F16 : 0xFFF4F5F7;
                getWindow().setStatusBarColor(c);
                getWindow().setNavigationBarColor(c);
                if (Build.VERSION.SDK_INT >= 26) {
                    int f = getWindow().getDecorView().getSystemUiVisibility();
                    f = dark ? (f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR) : (f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
                    getWindow().getDecorView().setSystemUiVisibility(f);
                }
            } });
        }
    }
}
