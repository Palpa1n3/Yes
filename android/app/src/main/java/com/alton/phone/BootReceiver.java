package com.alton.phone;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Proximity alerts are cleared when the phone restarts: set the workplace one up again. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        // An update clears the alert too, and may have gone in while Alton was closed.
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            PlaceAlerts.register(ctx);
            UpdateJob.schedule(ctx);
        }
    }
}
