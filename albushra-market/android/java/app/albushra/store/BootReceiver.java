package app.albushra.store;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Keep the background check scheduled after a reboot or an update of the store app. */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) Store.schedule(c);
    }
}
