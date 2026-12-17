package app.albushra.store;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

import org.json.JSONObject;

import java.io.File;

/** Result of an install session: ask the user if Android needs it, then report back. */
public class InstallReceiver extends BroadcastReceiver {
    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context ctx, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        String pkg = intent.getStringExtra("pkg"), title = intent.getStringExtra("title");
        boolean quiet = intent.getBooleanExtra("quiet", false);
        int nid = pkg == null ? 1 : pkg.hashCode();
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = Build.VERSION.SDK_INT >= 33 ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class) : (Intent) intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm == null) return;
            confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (MainActivity.visible && !quiet) {
                try { ctx.startActivity(confirm); return; } catch (Exception ignore) {}
            }
            PendingIntent tap = PendingIntent.getActivity(ctx, nid, confirm, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Store.notify(ctx, Store.CH_UPDATES, nid, "«" + title + "» جاهز للتثبيت", "الملف مفحوص ومطابق. اضغط لإكمال التثبيت.", tap);
            return;
        }
        String file = intent.getStringExtra("file");
        if (file != null) new File(file).delete();
        JSONObject e = new JSONObject();
        try {
            e.put("package", pkg);
            if (status == PackageInstaller.STATUS_SUCCESS) {
                e.put("type", "installed");
                if (quiet || !MainActivity.visible) Store.notify(ctx, Store.CH_INSTALLS, nid, "تم تحديث «" + title + "»", "إصدار مفحوص من سوق بشرى", null);
            } else if (status != PackageInstaller.STATUS_FAILURE_ABORTED) {
                String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                e.put("type", "error");
                e.put("message", status == PackageInstaller.STATUS_FAILURE_CONFLICT ? "يوجد تطبيق بنفس الاسم موقّع بمفتاح آخر" : status == PackageInstaller.STATUS_FAILURE_STORAGE ? "المساحة غير كافية" : "لم يكتمل التثبيت" + (msg != null ? " (" + msg + ")" : ""));
            } else {
                e.put("type", "cancelled");
            }
        } catch (Exception ignore) {}
        MainActivity.send(e);
    }
}
