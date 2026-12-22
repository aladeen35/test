package app.albushra.ameer;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.SystemClock;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.text.InputType;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The owner's dashboard behind a fingerprint. The P-256 key lives in the phone's secure
 * hardware and signs only right after a strong biometric check; the server (worker/appauth.js)
 * checks that signature on a fresh challenge and gives a 12-hour session cookie.
 */
public class MainActivity extends Activity {
    private static final String HOST = "hq.albushra.app", BASE = "https://" + HOST;
    private static final String KEY = "ameer-login";
    private static final int PICK = 7;
    private static final long RELOCK_MS = 60_000; // away for a minute: ask for the finger again

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private SharedPreferences prefs;
    private WebView web;
    private LinearLayout lock;
    private TextView note;
    private EditText codeBox;
    private Button action;
    private ValueCallback<Uri[]> picker;
    private CancellationSignal prompt;
    private boolean open, busy, loaded, picking;
    private long left, cancelled = -10_000;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("app", MODE_PRIVATE);
        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        setupWeb();
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        root.addView(buildLock(), new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);
        showLock(null);
        handleLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        handleLink(i);
    }

    private void handleLink(Intent i) {
        Uri u = i == null ? null : i.getData();
        if (u != null && "ameerhq".equals(u.getScheme()) && "pair".equals(u.getHost()) && device() == null) {
            String c = u.getQueryParameter("code");
            if (c != null && c.length() <= 24) codeBox.setText(c);
        }
        if (i != null) i.setData(null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (open && !picking && SystemClock.elapsedRealtime() - left > RELOCK_MS) showLock(null);
        picking = false;
        // not right after the owner cancelled the prompt, or it would come back for ever
        if (!open && !busy && device() != null && SystemClock.elapsedRealtime() - cancelled > 2000) signIn(false);
    }

    @Override
    protected void onPause() {
        super.onPause();
        left = SystemClock.elapsedRealtime();
        web.onPause();
    }

    @Override
    protected void onDestroy() {
        if (prompt != null) prompt.cancel();
        io.shutdownNow();
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (open && web.canGoBack()) web.goBack(); else moveTaskToBack(true);
    }

    /* ---------- the lock screen ---------- */
    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    private String device() { return prefs.getString("device", null); }

    private View buildLock() {
        lock = new LinearLayout(this);
        lock.setOrientation(LinearLayout.VERTICAL);
        lock.setGravity(Gravity.CENTER);
        lock.setPadding(dp(28), dp(28), dp(28), dp(28));
        lock.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        lock.setClickable(true);
        lock.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{0xFF16294B, 0xFF0B0D17, 0xFF0B0D17}));
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.mark);
        lock.addView(logo, new LinearLayout.LayoutParams(dp(112), dp(112)));
        lock.addView(text("مقر البشرى", 26, 0xFFFFFFFF, true));
        note = text("", 15, 0xFFB9C0DC, false);
        lock.addView(note);
        codeBox = new EditText(this);
        codeBox.setHint("رمز الربط");
        codeBox.setHintTextColor(0xFF7D86A8);
        codeBox.setTextColor(Color.WHITE);
        codeBox.setGravity(Gravity.CENTER);
        codeBox.setSingleLine(true);
        codeBox.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        codeBox.setTextDirection(View.TEXT_DIRECTION_LTR);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(dp(290), dp(54));
        p.topMargin = dp(14);
        lock.addView(codeBox, p);
        action = new Button(this);
        action.setAllCaps(false);
        action.setTextSize(17);
        action.setTextColor(0xFF13294B);
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, new int[]{0xFFB28D38, 0xFFDDBB69});
        g.setCornerRadius(dp(16));
        action.setBackground(g);
        action.setStateListAnimator(null);
        action.setOnClickListener(v -> { if (device() == null) pair(); else signIn(true); });
        p = new LinearLayout.LayoutParams(dp(290), dp(56));
        p.topMargin = dp(18);
        lock.addView(action, p);
        return lock;
    }

    private TextView text(String s, int sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        t.setLineSpacing(dp(4), 1f);
        if (bold) t.setTypeface(null, android.graphics.Typeface.BOLD);
        t.setPadding(0, dp(12), 0, 0);
        return t;
    }

    private void showLock(String message) {
        open = false;
        boolean fresh = device() == null;
        lock.setVisibility(View.VISIBLE);
        web.setVisibility(View.INVISIBLE);
        codeBox.setVisibility(fresh ? View.VISIBLE : View.GONE);
        action.setText(fresh ? "اربط الهاتف ببصمتي" : "ادخل بالبصمة");
        note.setText(message != null ? message : fresh
                ? "من لوحة أمير في المتصفح: المزيد ← الأجهزة ← اربط هذا الهاتف.\nثم ألصق الرمز هنا."
                : "ضع إصبعك للدخول");
        setBusy(false);
    }

    private void setBusy(boolean b) {
        busy = b;
        action.setEnabled(!b);
        action.setAlpha(b ? 0.5f : 1f);
    }

    private void fail(String m) { runOnUiThread(() -> { if (!isFinishing()) showLock(m); }); }

    /* ---------- key and biometrics ---------- */
    private boolean fingerReady(boolean mayOpenSettings) {
        int r = getSystemService(BiometricManager.class).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        if (r == BiometricManager.BIOMETRIC_SUCCESS) return true;
        if (r == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) {
            showLock("سجّل بصمتك في إعدادات الهاتف أولًا، ثم عد إلى هنا.");
            if (mayOpenSettings) try { startActivity(new Intent(Settings.ACTION_BIOMETRIC_ENROLL).putExtra(Settings.EXTRA_BIOMETRIC_AUTHENTICATORS_ALLOWED, BiometricManager.Authenticators.BIOMETRIC_STRONG)); } catch (Exception ignored) { }
        } else showLock("مستشعر البصمة غير متاح الآن في هذا الهاتف.");
        return false;
    }

    private byte[] newKey() throws Exception {
        try { return newKey(true); } catch (Exception noStrongBox) { return newKey(false); }
    }

    private byte[] newKey(boolean strongBox) throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
        g.initialize(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setUserAuthenticationRequired(true)
                .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG) // every use
                .setInvalidatedByBiometricEnrollment(true) // a new finger added to the phone needs a new pairing
                .setIsStrongBoxBacked(strongBox)
                .build());
        return g.generateKeyPair().getPublic().getEncoded();
    }

    private Signature signer() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        PrivateKey k = (PrivateKey) ks.getKey(KEY, null);
        if (k == null) throw new KeyPermanentlyInvalidatedException();
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initSign(k);
        return s;
    }

    private void forget(String m) {
        prefs.edit().remove("device").apply();
        fail(m);
    }

    private void pair() {
        String code = codeBox.getText().toString().trim();
        if (code.replaceAll("[^A-Za-z2-7]", "").length() != 16) { note.setText("الرمز 16 حرفًا، انسخه كاملًا من اللوحة."); return; }
        if (busy || !fingerReady(true)) return;
        setBusy(true);
        note.setText("جارٍ الربط…");
        io.execute(() -> {
            try {
                String pub = Base64.encodeToString(newKey(), Base64.NO_WRAP);
                Reply r = post("/app/pair", new JSONObject().put("code", code).put("name", Build.MANUFACTURER + " " + Build.MODEL).put("key", pub));
                if (r.status == 403) { fail("الرمز غير صحيح أو انتهت مدته. أنشئ رمزًا جديدًا من اللوحة."); return; }
                if (r.status != 200) { fail("تعذّر الربط (" + r.status + "). حاول مرة أخرى."); return; }
                prefs.edit().putString("device", r.json.getString("device")).apply();
                runOnUiThread(() -> { codeBox.setText(""); showLock(null); signIn(true); });
            } catch (java.io.IOException e) { fail("لا يوجد اتصال بالإنترنت."); } catch (Exception e) { fail("تعذّر إنشاء مفتاح البصمة في هذا الهاتف."); }
        });
    }

    private void signIn(boolean tapped) {
        if (busy || !fingerReady(tapped)) return;
        setBusy(true);
        note.setText("ضع إصبعك للدخول");
        final Signature s;
        try { s = signer(); } catch (KeyPermanentlyInvalidatedException e) { forget("تغيّرت البصمات المسجّلة في الهاتف. لحمايتك، اربطه من جديد من اللوحة."); return; } catch (Exception e) { fail("تعذّر فتح مفتاح البصمة. حاول مرة أخرى."); return; }
        io.execute(() -> {
            try {
                Reply r = post("/app/challenge", new JSONObject().put("device", device()));
                if (r.status == 403) { forget("حُذف هذا الهاتف من اللوحة. اربطه من جديد."); return; }
                if (r.status != 200) { fail("الخادم لا يستجيب الآن (" + r.status + ")."); return; }
                String ch = r.json.getString("challenge");
                runOnUiThread(() -> ask(s, ch));
            } catch (java.io.IOException e) { fail("لا يوجد اتصال بالإنترنت."); } catch (Exception e) { fail("حدث خطأ غير متوقع. حاول مرة أخرى."); }
        });
    }

    private void ask(Signature s, String challenge) {
        if (isFinishing()) return;
        prompt = new CancellationSignal();
        new BiometricPrompt.Builder(this)
                .setTitle("أمير — مقر البشرى")
                .setSubtitle("الدخول بالبصمة")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .setNegativeButton("إلغاء", getMainExecutor(), (d, w) -> { cancelled = SystemClock.elapsedRealtime(); showLock(null); })
                .build()
                .authenticate(new BiometricPrompt.CryptoObject(s), prompt, getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                    @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) { finishLogin(r.getCryptoObject().getSignature(), challenge); }
                    @Override public void onAuthenticationError(int c, CharSequence m) {
                        cancelled = SystemClock.elapsedRealtime();
                        showLock(c == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT || c == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT ? "محاولات كثيرة. افتح قفل الهاتف ثم حاول مجددًا." : null);
                    }
                });
    }

    private void finishLogin(Signature s, String challenge) {
        note.setText("جارٍ الدخول…");
        io.execute(() -> {
            try {
                s.update(challenge.getBytes(StandardCharsets.UTF_8));
                Reply r = post("/app/login", new JSONObject().put("challenge", challenge).put("sig", Base64.encodeToString(s.sign(), Base64.NO_WRAP)));
                if (r.status != 200 || r.cookie == null) { fail("لم يُقبل الدخول. حاول مرة أخرى."); return; }
                runOnUiThread(() -> CookieManager.getInstance().setCookie(BASE, r.cookie, ok -> enter()));
            } catch (java.io.IOException e) { fail("لا يوجد اتصال بالإنترنت."); } catch (Exception e) { fail("تعذّر التوقيع بالبصمة. حاول مرة أخرى."); }
        });
    }

    private void enter() {
        CookieManager.getInstance().flush();
        setBusy(false);
        open = true;
        if (!loaded) { loaded = true; web.loadUrl(BASE + "/hq.html"); }
        web.setVisibility(View.VISIBLE);
        lock.setVisibility(View.GONE);
    }

    /* ---------- network ---------- */
    private static final class Reply { int status; JSONObject json; String cookie; }

    private Reply post(String path, JSONObject body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(BASE + path).openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(20000);
            c.setInstanceFollowRedirects(false);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("content-type", "application/json");
            c.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));
            Reply r = new Reply();
            r.status = c.getResponseCode();
            InputStream in = r.status < 400 ? c.getInputStream() : c.getErrorStream();
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; in != null && o.size() < 65536 && (n = in.read(buf)) > 0; ) o.write(buf, 0, n);
            try { r.json = new JSONObject(o.toString("UTF-8")); } catch (org.json.JSONException e) { r.json = new JSONObject(); if (r.status == 200) r.status = 502; }
            List<String> set = c.getHeaderFields().get("set-cookie");
            if (set == null) set = c.getHeaderFields().get("Set-Cookie");
            if (set != null && !set.isEmpty()) r.cookie = set.get(0);
            return r;
        } finally { c.disconnect(); }
    }

    /* ---------- the dashboard ---------- */
    private void setupWeb() {
        web.setBackgroundColor(0xFF0B0D17);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setTextZoom(100);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("https".equals(u.getScheme()) && HOST.equals(u.getHost())) return false;
                // everything else opens in the browser or its own app, never in here
                if ("https".equals(u.getScheme()) || "http".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (Exception ignored) { }
                return true;
            }

            @Override
            public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (e.getStatusCode() != 401 || !HOST.equals(r.getUrl().getHost())) return;
                // session over (12 hours, or this phone was removed): back to the finger
                v.post(() -> { if (open) { loaded = false; showLock("انتهت الجلسة. ادخل بالبصمة من جديد."); } });
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) { loaded = false; v.loadUrl("about:blank"); showLock("تعذّر فتح اللوحة. تأكد من الاتصال ثم ادخل من جديد."); }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                picking = true;
                try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), PICK); } catch (Exception e) { picker = null; picking = false; return false; }
                return true;
            }
        });
    }

    @Override
    protected void onActivityResult(int q, int r, Intent d) {
        if (q != PICK || picker == null) return;
        picker.onReceiveValue(r == RESULT_OK && d != null && d.getData() != null ? new Uri[]{d.getData()} : null);
        picker = null;
    }
}
