package com.alton.phone;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Updates Alton while it is closed. Every few hours Android runs this: if a newer version is out
 * and can go in with no Install screen (Android 12+, Alton installed itself last time), it is
 * downloaded, checked and installed. It never installs while Alton is on screen.
 */
public class UpdateJob extends JobService {
    private static final int ID = 4107;
    private static final long EVERY = 3 * 60 * 60 * 1000L;
    private static final String SITE = "https://palpa1n3.github.io/Yes/version.json";
    private static final String RELEASES = "https://github.com/Palpa1n3/Yes/releases/download/v";

    static void schedule(Context ctx) {
        // Runs as the app opens: updating in the background must never stop Alton opening.
        try {
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null || js.getPendingJob(ID) != null) return;
            js.schedule(new JobInfo.Builder(ID, new ComponentName(ctx, UpdateJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(EVERY)
                .setPersisted(true)
                .build());
        } catch (RuntimeException e) {
            android.util.Log.w("Alton", "Background updates couldn't be set up", e);
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final Context ctx = getApplicationContext();
        new Thread(() -> {
            try {
                run(ctx);
            } catch (Exception ignored) {
                // No signal, or the new version isn't built yet: try again next time.
            }
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return false;
    }

    private static void run(Context ctx) throws Exception {
        if (!SelfUpdate.prefs(ctx).getBoolean("auto", true) || !SelfUpdate.silentPossible(ctx)) return;
        if (MainActivity.visible) return;
        String latest = latestVersion();
        String mine = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionName;
        if (!newer(latest, mine)) return;
        SelfUpdate.download(ctx, RELEASES + latest + "/Alton.apk", p -> {});
        if (!MainActivity.visible) SelfUpdate.install(ctx);
    }

    private static String latestVersion() throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(SITE + "?t=" + System.currentTimeMillis()).openConnection();
        c.setConnectTimeout(20_000);
        c.setReadTimeout(20_000);
        try (BufferedReader in = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
            String line = in.readLine();
            return line == null ? "" : new JSONObject(line).optString("version", "");
        } finally {
            c.disconnect();
        }
    }

    /** "1.10.0" is newer than "1.9.2"; anything that isn't three numbers is not newer. */
    static boolean newer(String a, String b) {
        if (a == null || b == null || !a.matches("\\d+\\.\\d+\\.\\d+")) return false;
        String[] x = a.split("\\.");
        String[] y = b.split("\\.");
        for (int i = 0; i < 3; i++) {
            int p = Integer.parseInt(x[i]);
            int q = i < y.length && y[i].matches("\\d+") ? Integer.parseInt(y[i]) : 0;
            if (p != q) return p > q;
        }
        return false;
    }
}
