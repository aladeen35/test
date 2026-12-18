package app.albushra.store;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

/** Shared helpers: the store origin, HTTP, fingerprints, installed apps, notifications. */
final class Store {
    static final String ORIGIN = "https://store.albushra.app";
    static final String HOST = "store.albushra.app";
    static final String UA_TAG = " AlBushraStore/" + BuildInfo.VERSION_NAME;
    static final String CH_UPDATES = "updates", CH_INSTALLS = "installs", CH_ALERTS = "alerts";
    static final int JOB_ID = 4201;

    private Store() {}

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("store", Context.MODE_PRIVATE); }

    // ------------------------------------------------------------ HTTP (with the WebView session cookie)
    static JSONObject http(String method, String path, String jsonBody, boolean withCookie) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(path.startsWith("http") ? path : ORIGIN + path).openConnection();
        h.setRequestMethod(method);
        h.setConnectTimeout(15000);
        h.setReadTimeout(30000);
        h.setRequestProperty("x-bushra", "1");
        h.setRequestProperty("accept", "application/json");
        h.setRequestProperty("user-agent", "Android" + UA_TAG);
        if (withCookie) {
            String ck = CookieManager.getInstance().getCookie(ORIGIN);
            if (ck != null) h.setRequestProperty("cookie", ck);
        }
        if (jsonBody != null) {
            h.setDoOutput(true);
            h.setRequestProperty("content-type", "application/json");
            OutputStream o = h.getOutputStream();
            o.write(jsonBody.getBytes("UTF-8"));
            o.close();
        }
        int code = h.getResponseCode();
        InputStream in = code >= 400 ? h.getErrorStream() : h.getInputStream();
        String txt = in == null ? "{}" : readAll(in);
        JSONObject j;
        try { j = new JSONObject(txt); } catch (Exception e) { j = new JSONObject(); }
        j.put("_status", code);
        return j;
    }

    static String readAll(InputStream in) throws Exception {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
        in.close();
        return b.toString("UTF-8");
    }

    // ------------------------------------------------------------ fingerprints
    static String hex(byte[] b, boolean colons) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < b.length; i++) {
            if (colons && i > 0) s.append(':');
            s.append(String.format(Locale.ROOT, "%02X", b[i] & 0xff));
        }
        return s.toString();
    }

    static String sha256File(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        InputStream in = new FileInputStream(f);
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        in.close();
        return hex(md.digest(), false).toLowerCase(Locale.ROOT);
    }

    /** SHA-256 of the current signing certificate, "AB:CD:…" like the store shows it. */
    @SuppressWarnings("deprecation")
    static String certOf(PackageInfo pi) {
        try {
            Signature[] sigs = null;
            if (Build.VERSION.SDK_INT >= 28 && pi.signingInfo != null) {
                sigs = pi.signingInfo.hasMultipleSigners() ? pi.signingInfo.getApkContentsSigners() : pi.signingInfo.getSigningCertificateHistory();
                if (sigs != null && sigs.length > 0 && !pi.signingInfo.hasMultipleSigners()) sigs = new Signature[] { sigs[sigs.length - 1] };
            }
            if (sigs == null || sigs.length == 0) sigs = pi.signatures;
            if (sigs == null || sigs.length == 0) return null;
            return hex(MessageDigest.getInstance("SHA-256").digest(sigs[0].toByteArray()), true);
        } catch (Exception e) { return null; }
    }

    @SuppressWarnings("deprecation")
    static int sigFlags() { return Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES; }

    @SuppressWarnings("deprecation")
    static long versionCode(PackageInfo pi) { return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode; }

    static PackageInfo installed(Context c, String pkg) {
        try { return c.getPackageManager().getPackageInfo(pkg, sigFlags()); } catch (Exception e) { return null; }
    }

    static JSONObject describe(Context c, String pkg) {
        JSONObject o = new JSONObject();
        try {
            o.put("package", pkg);
            PackageInfo pi = installed(c, pkg);
            o.put("installed", pi != null);
            if (pi != null) {
                o.put("versionCode", versionCode(pi));
                o.put("versionName", pi.versionName == null ? "" : pi.versionName);
                o.put("cert", certOf(pi));
                String by = null;
                try { by = Build.VERSION.SDK_INT >= 30 ? c.getPackageManager().getInstallSourceInfo(pkg).getInstallingPackageName() : c.getPackageManager().getInstallerPackageName(pkg); } catch (Exception ignore) {}
                o.put("byStore", c.getPackageName().equals(by));
            }
        } catch (Exception ignore) {}
        return o;
    }

    /** Installed apps that are also in the store's catalogue (only these are ever sent to the server). */
    static JSONArray installedOf(Context c, JSONArray packages) {
        JSONArray out = new JSONArray();
        for (int i = 0; i < packages.length(); i++) {
            String p = packages.optString(i);
            PackageInfo pi = installed(c, p);
            if (pi == null) continue;
            try {
                JSONObject o = new JSONObject();
                o.put("package", p);
                o.put("versionCode", versionCode(pi));
                o.put("cert", certOf(pi));
                out.put(o);
            } catch (Exception ignore) {}
        }
        return out;
    }

    // ------------------------------------------------------------ notifications
    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CH_UPDATES, c.getString(R.string.ch_updates), NotificationManager.IMPORTANCE_DEFAULT));
        nm.createNotificationChannel(new NotificationChannel(CH_INSTALLS, c.getString(R.string.ch_installs), NotificationManager.IMPORTANCE_LOW));
        nm.createNotificationChannel(new NotificationChannel(CH_ALERTS, c.getString(R.string.ch_alerts), NotificationManager.IMPORTANCE_HIGH));
    }

    static PendingIntent openPath(Context c, String path, int req) {
        Intent i = new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse(path != null && path.startsWith("/") ? ORIGIN + path : ORIGIN + "/"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @SuppressWarnings("deprecation")
    static void notify(Context c, String channel, int id, String title, String text, PendingIntent tap) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return;
        channels(c);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, channel) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text).setAutoCancel(true)
                .setStyle(new Notification.BigTextStyle().bigText(text)).setColor(0xFF2F6FE0);
        if (tap != null) b.setContentIntent(tap);
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(id, b.build());
    }

    // ------------------------------------------------------------ background checks
    static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == JOB_ID) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, UpdateJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(30 * 60 * 1000L)
                .setPersisted(true)
                .build());
    }
}
