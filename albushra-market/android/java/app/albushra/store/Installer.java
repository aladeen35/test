package app.albushra.store;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Download → verify → install. Nothing is handed to the system installer unless:
 *  1. the file's SHA-256 equals the fingerprint the store scanned,
 *  2. the package name and signing certificate inside the APK equal the approved ones,
 *  3. if the app is already installed, the new file is signed by the same key and is newer.
 */
final class Installer {
    interface Listener { void event(JSONObject e); }

    private static final Set<String> running = new HashSet<>();

    static final class Job {
        String url, sha256, cert, pkg, title;
        long versionCode;
        boolean quiet; // background auto-update
    }

    static boolean busy(String pkg) { synchronized (running) { return running.contains(pkg); } }

    static void start(final Context ctx, final Job j, final Listener l) {
        synchronized (running) {
            if (running.contains(j.pkg)) return;
            running.add(j.pkg);
        }
        new Thread(new Runnable() {
            @Override public void run() {
                try { runJob(ctx.getApplicationContext(), j, l); }
                catch (Exception e) { emit(l, j, "error", "تعذّر التثبيت: " + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()), -1); }
                finally { synchronized (running) { running.remove(j.pkg); } }
            }
        }, "install-" + j.pkg).start();
    }

    static void emit(Listener l, Job j, String type, String msg, int pct) {
        if (l == null) return;
        try {
            JSONObject e = new JSONObject();
            e.put("type", type);
            e.put("package", j.pkg);
            if (msg != null) e.put("message", msg);
            if (pct >= 0) e.put("pct", pct);
            l.event(e);
        } catch (Exception ignore) {}
    }

    private static void runJob(Context ctx, Job j, Listener l) throws Exception {
        URL u = new URL(j.url);
        if (!"https".equals(u.getProtocol()) || !Store.HOST.equals(u.getHost()) || !u.getPath().startsWith("/dl/"))
            throw new SecurityException("رابط تنزيل غير موثوق");
        if (j.sha256 == null || !j.sha256.matches("[0-9a-fA-F]{64}")) throw new SecurityException("بصمة الملف مفقودة");
        if (j.cert == null || j.cert.length() < 64) throw new SecurityException("بصمة التوقيع مفقودة");

        // 1) download (resumable by simply retrying; files are small enough)
        File dir = new File(ctx.getCacheDir(), "apk");
        dir.mkdirs();
        File f = new File(dir, j.pkg + ".apk");
        HttpURLConnection h = (HttpURLConnection) u.openConnection();
        h.setConnectTimeout(20000);
        h.setReadTimeout(60000);
        h.setRequestProperty("user-agent", "Android" + Store.UA_TAG);
        int code = h.getResponseCode();
        if (code != 200) throw new Exception("الخادم رد بـ " + code);
        long total = h.getContentLength();
        InputStream in = h.getInputStream();
        OutputStream out = new FileOutputStream(f);
        byte[] buf = new byte[65536];
        long got = 0;
        int n, last = -1;
        while ((n = in.read(buf)) > 0) {
            out.write(buf, 0, n);
            got += n;
            int pct = total > 0 ? (int) (got * 100 / total) : -1;
            if (pct != last && pct >= 0) { last = pct; emit(l, j, "progress", null, pct); }
        }
        out.close();
        in.close();

        // 2) verify the exact file the store scanned
        emit(l, j, "verifying", "مطابقة البصمة والتوقيع…", -1);
        String sha = Store.sha256File(f);
        if (!sha.equalsIgnoreCase(j.sha256)) { f.delete(); throw new SecurityException("بصمة الملف لا تطابق الملف المفحوص — أوقفنا التثبيت"); }
        PackageManager pm = ctx.getPackageManager();
        PackageInfo arc = pm.getPackageArchiveInfo(f.getAbsolutePath(), Store.sigFlags());
        if (arc == null) { f.delete(); throw new SecurityException("ملف التطبيق تالف"); }
        if (!j.pkg.equals(arc.packageName)) { f.delete(); throw new SecurityException("اسم الحزمة داخل الملف مختلف — أوقفنا التثبيت"); }
        if (arc.applicationInfo != null) { arc.applicationInfo.sourceDir = f.getAbsolutePath(); arc.applicationInfo.publicSourceDir = f.getAbsolutePath(); }
        String cert = Store.certOf(arc);
        if (cert == null || !cert.equalsIgnoreCase(j.cert)) { f.delete(); throw new SecurityException("شهادة التوقيع لا تطابق الناشر المعتمد — أوقفنا التثبيت"); }
        PackageInfo cur = Store.installed(ctx, j.pkg);
        if (cur != null) {
            String curCert = Store.certOf(cur);
            if (curCert != null && !curCert.equalsIgnoreCase(cert)) { f.delete(); throw new SecurityException("النسخة المثبتة على جهازك موقّعة بمفتاح آخر. احذفها أولاً ثم ثبّت من السوق"); }
            if (Store.versionCode(cur) >= Store.versionCode(arc)) { f.delete(); emit(l, j, "done", "لديك هذا الإصدار أو أحدث", -1); return; }
        }

        // 3) hand it to the system installer
        emit(l, j, "installing", "جارٍ التثبيت…", -1);
        PackageInstaller pi = pm.getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(j.pkg);
        p.setSize(f.length());
        if (Build.VERSION.SDK_INT >= 26) p.setInstallReason(PackageManager.INSTALL_REASON_USER);
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int sid = pi.createSession(p);
        PackageInstaller.Session s = pi.openSession(sid);
        try {
            OutputStream so = s.openWrite("base.apk", 0, f.length());
            InputStream fi = new FileInputStream(f);
            while ((n = fi.read(buf)) > 0) so.write(buf, 0, n);
            s.fsync(so);
            so.close();
            fi.close();
            Intent done = new Intent(ctx, InstallReceiver.class)
                    .putExtra("pkg", j.pkg).putExtra("title", j.title == null ? j.pkg : j.title)
                    .putExtra("quiet", j.quiet).putExtra("file", f.getAbsolutePath());
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            s.commit(PendingIntent.getBroadcast(ctx, sid, done, flags).getIntentSender());
        } finally {
            s.close();
        }
    }

    static String lower(String s) { return s == null ? null : s.toLowerCase(Locale.ROOT); }
}
