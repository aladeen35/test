package app.albushra.store;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Every 30 minutes (when there is a network): show new store notifications for the
 * signed-in user, and every 6 hours check installed store apps for approved updates.
 * Only packages that exist in the store catalogue are sent, never the full app list.
 */
public class UpdateJob extends JobService {
    private static final long UPDATE_EVERY = 6 * 3600 * 1000L;

    @Override public boolean onStartJob(final JobParameters p) {
        new Thread(() -> { work(getApplicationContext(), false); jobFinished(p, false); }, "store-job").start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { return true; }

    static void runAsync(final Context c, final boolean force) {
        new Thread(() -> work(c, force), "store-check").start();
    }

    static synchronized void work(Context c, boolean force) {
        try { notifications(c); } catch (Exception ignore) {}
        SharedPreferences sp = Store.prefs(c);
        if (!force && System.currentTimeMillis() - sp.getLong("last_check", 0) < UPDATE_EVERY) return;
        try { updates(c, force); sp.edit().putLong("last_check", System.currentTimeMillis()).apply(); } catch (Exception ignore) {}
        if (force || System.currentTimeMillis() - sp.getLong("last_security", 0) > 7 * 86400 * 1000L) {
            try { security(c); sp.edit().putLong("last_security", System.currentTimeMillis()).apply(); } catch (Exception ignore) {}
        }
    }

    /** Weekly: store apps that were pulled, or installed copies signed by another key. */
    private static void security(Context c) throws Exception {
        JSONObject pk = Store.http("GET", "/api/v1/packages", null, false);
        JSONArray all = new JSONArray();
        JSONArray a = pk.optJSONArray("packages"), w = pk.optJSONArray("watch");
        if (a != null) for (int i = 0; i < a.length(); i++) all.put(a.get(i));
        if (w != null) for (int i = 0; i < w.length(); i++) all.put(w.get(i));
        JSONArray mine = Store.installedOf(c, all);
        if (mine.length() == 0) return;
        JSONObject r = Store.http("POST", "/api/v1/security-report", new JSONObject().put("apps", mine).toString(), false);
        JSONArray issues = r.optJSONArray("issues");
        if (issues == null) return;
        int red = 0;
        String first = null;
        for (int i = 0; i < issues.length(); i++) if ("red".equals(issues.getJSONObject(i).optString("level"))) { red++; if (first == null) first = issues.getJSONObject(i).optString("title"); }
        if (red == 0) return;
        Store.notify(c, Store.CH_ALERTS, 88, "تنبيه أمان من سوق بشرى", (red == 1 ? "«" + first + "» يحتاج انتباهك" : red + " تطبيقات تحتاج انتباهك") + " — اضغط لعرض التقرير", Store.openPath(c, "/account/security", 88));
    }

    private static boolean signedIn() {
        String ck = CookieManager.getInstance().getCookie(Store.ORIGIN);
        return ck != null && ck.contains("bm_s=");
    }

    private static void notifications(Context c) throws Exception {
        if (!signedIn()) return;
        JSONObject r = Store.http("GET", "/api/me/notifications", null, true);
        if (r.optInt("_status") != 200) return;
        JSONArray list = r.optJSONArray("notifications");
        if (list == null) return;
        SharedPreferences sp = Store.prefs(c);
        long seen = sp.getLong("notif_seen", 0), max = seen;
        int shown = 0;
        for (int i = 0; i < list.length(); i++) {
            JSONObject n = list.getJSONObject(i);
            long at = n.optLong("created_at");
            if (at > max) max = at;
            if (seen == 0 || at <= seen || !n.isNull("read_at") || shown >= 3) continue;
            Store.notify(c, Store.CH_ALERTS, (int) (at % 100000) + 1000, n.optString("title"), n.optString("body"), Store.openPath(c, n.optString("url", "/account/notifications"), (int) (at % 100000)));
            shown++;
        }
        sp.edit().putLong("notif_seen", max == 0 ? System.currentTimeMillis() : max).apply();
    }

    private static void updates(Context c, boolean force) throws Exception {
        JSONObject pk = Store.http("GET", "/api/v1/packages", null, false);
        JSONArray all = pk.optJSONArray("packages");
        if (all == null) return;
        JSONArray mine = Store.installedOf(c, all);
        if (mine.length() == 0) return;
        JSONObject r = Store.http("POST", "/api/v1/updates", new JSONObject().put("apps", mine).toString(), false);
        JSONArray ups = r.optJSONArray("updates");
        if (ups == null) return;
        SharedPreferences sp = Store.prefs(c);
        sp.edit().putString("last_updates", ups.toString()).apply();
        MainActivity.send(MainActivity.event("updates").put("count", ups.length()));
        if (ups.length() == 0) return;

        boolean auto = sp.getBoolean("auto_update", true);
        boolean wifiOnly = sp.getBoolean("wifi_only", true);
        ConnectivityManager cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
        boolean metered = cm == null || cm.isActiveNetworkMetered();
        boolean canAuto = auto && (!wifiOnly || !metered) && (android.os.Build.VERSION.SDK_INT < 26 || c.getPackageManager().canRequestPackageInstalls());

        StringBuilder names = new StringBuilder();
        int manual = 0;
        for (int i = 0; i < ups.length(); i++) {
            JSONObject u = ups.getJSONObject(i);
            String pkg = u.getString("package");
            boolean byStore = Store.describe(c, pkg).optBoolean("byStore");
            if (canAuto && !u.optBoolean("paid") && byStore && !Installer.busy(pkg)) {
                JSONObject d = Store.http("POST", "/api/items/" + u.getString("itemId") + "/download", "{}", true);
                if (d.optInt("_status") == 200 && d.has("url")) {
                    Installer.Job j = new Installer.Job();
                    j.url = Store.ORIGIN + d.getString("url"); j.sha256 = u.getString("sha256"); j.cert = u.getString("cert");
                    j.pkg = pkg; j.title = u.optString("title", pkg); j.versionCode = u.optLong("versionCode"); j.quiet = true;
                    Installer.start(c, j, MainActivity.LISTENER);
                    continue;
                }
            }
            manual++;
            if (names.length() > 0) names.append("، ");
            names.append(u.optString("title", pkg));
        }
        if (manual == 0) return;
        String key = names.toString();
        if (!force && key.equals(sp.getString("notified_updates", ""))) return;
        sp.edit().putString("notified_updates", key).apply();
        Store.notify(c, Store.CH_UPDATES, 77, manual == 1 ? "تحديث متاح" : "تحديثات متاحة (" + manual + ")", key + " — إصدارات مفحوصة وموقّعة بنفس مفتاح الناشر", Store.openPath(c, "/account/apps", 77));
    }
}
