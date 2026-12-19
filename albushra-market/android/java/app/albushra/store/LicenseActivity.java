package app.albushra.store;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

/**
 * A paid app calls:
 *   startActivityForResult(new Intent("app.albushra.store.action.LICENSE").setPackage("app.albushra.store"), REQ)
 * and receives RESULT_OK with extra "token" (an ES256 JWT for its own package and the
 * signed-in user), or RESULT_CANCELED with extra "error": login | not_purchased | not_found | network.
 * The package is taken from the caller's identity, so an app can only get its own licence.
 */
public class LicenseActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        final String caller = getCallingPackage();
        if (caller == null) { finishWith(false, null, "use_startActivityForResult"); return; }
        new Thread(() -> {
            String token = null, err;
            try {
                JSONObject r = Store.http("GET", "/api/me/license/" + Uri.encode(caller), null, true);
                int st = r.optInt("_status");
                if (st == 200 && r.has("token")) { token = r.getString("token"); err = null; }
                else err = st == 401 ? "login" : st == 402 ? "not_purchased" : st == 404 ? "not_found" : "error";
            } catch (Exception e) { err = "network"; }
            final String t = token, e = err;
            new Handler(Looper.getMainLooper()).post(() -> {
                if ("login".equals(e)) startActivity(new Intent(this, MainActivity.class).setData(Uri.parse(Store.ORIGIN + "/login")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                finishWith(t != null, t, e);
            });
        }).start();
    }

    private void finishWith(boolean ok, String token, String err) {
        Intent out = new Intent();
        if (token != null) out.putExtra("token", token);
        if (err != null) out.putExtra("error", err);
        setResult(ok ? RESULT_OK : RESULT_CANCELED, out);
        finish();
    }
}
