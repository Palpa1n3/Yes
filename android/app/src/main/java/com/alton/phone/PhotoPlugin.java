package com.alton.phone;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The photo tools. Deliberately separate from Alton's chat: no tool can call it, and nothing it
 * reads goes to Claude, the PC, sync or logs. Deleting always goes through Android's own
 * confirmation.
 */
@CapacitorPlugin(
    name = "AltonPhotos",
    permissions = {
        @Permission(alias = "media", strings = {
            Manifest.permission.READ_MEDIA_IMAGES,
            Manifest.permission.READ_MEDIA_VIDEO,
            Manifest.permission.ACCESS_MEDIA_LOCATION,
        }),
        @Permission(alias = "storage", strings = {
            Manifest.permission.READ_EXTERNAL_STORAGE,
            Manifest.permission.ACCESS_MEDIA_LOCATION,
        }),
    }
)
public class PhotoPlugin extends Plugin {

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile boolean cancelled;
    private PhotoStore store;
    private Vault vault;
    private ActivityResultLauncher<IntentSenderRequest> confirm;
    private PluginCall waiting;
    private int waitingCount;

    @Override
    public void load() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        store = new PhotoStore(getContext());
        vault = new Vault(getContext());
        confirm = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            (ActivityResult result) -> {
                PluginCall call = waiting;
                waiting = null;
                if (call == null) return;
                boolean ok = result.getResultCode() == Activity.RESULT_OK;
                call.resolve(new JSObject().put("done", ok ? waitingCount : 0).put("cancelled", !ok));
            }
        );
    }

    @Override
    protected void handleOnStop() {
        if (vault != null) vault.lock();
        super.handleOnStop();
    }

    private boolean tooOld(PluginCall call) {
        if (store != null) return false;
        call.reject("The photo tools need Android 11 or newer.");
        return true;
    }

    private interface Job {
        JSObject run() throws Exception;
    }

    /** Off the screen's thread. Error messages are ours, never file names or contents. */
    private void later(PluginCall call, Job job) {
        worker.execute(() -> {
            try {
                call.resolve(job.run());
            } catch (Vault.Locked e) {
                call.reject(e.getMessage(), "LOCKED");
            } catch (IOException e) {
                call.reject(e.getMessage() == null ? "That didn't work." : e.getMessage());
            } catch (Exception e) {
                call.reject("That didn't work (" + e.getClass().getSimpleName() + ").");
            }
        });
    }

    private boolean granted(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private JSObject accessNow() {
        boolean all = Build.VERSION.SDK_INT >= 33
            ? granted(Manifest.permission.READ_MEDIA_IMAGES) && granted(Manifest.permission.READ_MEDIA_VIDEO)
            : granted(Manifest.permission.READ_EXTERNAL_STORAGE);
        boolean some = Build.VERSION.SDK_INT >= 34 && granted("android.permission.READ_MEDIA_VISUAL_USER_SELECTED");
        return new JSObject()
            .put("supported", store != null)
            .put("all", all)
            .put("partial", !all && some);
    }

    @PluginMethod
    public void access(PluginCall call) {
        call.resolve(accessNow());
    }

    @PluginMethod
    public void askAccess(PluginCall call) {
        if (tooOld(call)) return;
        requestPermissionForAlias(Build.VERSION.SDK_INT >= 33 ? "media" : "storage", call, "accessAnswered");
    }

    @PermissionCallback
    private void accessAnswered(PluginCall call) {
        call.resolve(accessNow());
    }

    /* ── Scanning ── */

    @PluginMethod
    public void scan(PluginCall call) {
        if (tooOld(call)) return;
        final boolean withTrashed = Boolean.TRUE.equals(call.getBoolean("withTrashed", false));
        final Set<Long> wanted = new HashSet<>();
        JSArray sizes = call.getArray("sizes", new JSArray());
        for (int i = 0; i < sizes.length(); i++) wanted.add(sizes.optLong(i));
        cancelled = false;
        later(call, () -> {
            JSONArray items = store.scan(withTrashed, wanted, (done, total) -> {
                notifyListeners("photoScan", new JSObject().put("done", done).put("total", total));
                return !cancelled;
            });
            return new JSObject().put("items", items).put("cancelled", cancelled).put("kept", new JSONArray(store.kept()));
        });
    }

    @PluginMethod
    public void cancelScan(PluginCall call) {
        cancelled = true;
        call.resolve();
    }

    @PluginMethod
    public void thumbnail(PluginCall call) {
        if (tooOld(call)) return;
        final long id = call.getData().optLong("id");
        final boolean video = Boolean.TRUE.equals(call.getBoolean("video", false));
        final int px = call.getData().optInt("px", 200);
        later(call, () -> new JSObject().put("url", store.thumbnail(id, video, px)));
    }

    @PluginMethod
    public void keep(PluginCall call) {
        if (tooOld(call)) return;
        final JSArray keys = call.getArray("keys", new JSArray());
        final boolean clear = Boolean.TRUE.equals(call.getBoolean("clear", false));
        later(call, () -> {
            Set<String> set = new HashSet<>();
            for (int i = 0; i < keys.length(); i++) set.add(keys.getString(i));
            store.keep(set, clear);
            return new JSObject();
        });
    }

    /* ── Deleting (always through Android's own "allow" box) ── */

    private boolean isFavourite(Uri uri) {
        try (Cursor c = getContext().getContentResolver()
                .query(uri, new String[] { MediaStore.MediaColumns.IS_FAVORITE }, null, null, null)) {
            return c != null && c.moveToFirst() && c.getInt(0) == 1;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /**
     * items: [{id, video}]. Without `permanent` they go to the recycle bin and favourites are
     * always left alone; with it (private clean-up, chosen by name) they are deleted for good.
     */
    @PluginMethod
    public void remove(PluginCall call) {
        if (tooOld(call)) return;
        if (waiting != null) {
            call.reject("Finish the box that's already open.");
            return;
        }
        boolean permanent = Boolean.TRUE.equals(call.getBoolean("permanent", false));
        JSArray items = call.getArray("items", new JSArray());
        List<Uri> uris = new ArrayList<>();
        for (int i = 0; i < items.length() && uris.size() < 500; i++) {
            JSONObject o = items.optJSONObject(i);
            if (o == null || !o.has("id")) continue;
            Uri uri = PhotoStore.uriFor(o.optLong("id"), o.optBoolean("video"));
            if (!permanent && isFavourite(uri)) continue;
            uris.add(uri);
        }
        if (uris.isEmpty()) {
            call.resolve(new JSObject().put("done", 0).put("cancelled", false));
            return;
        }
        try {
            PendingIntent ask = permanent
                ? MediaStore.createDeleteRequest(getContext().getContentResolver(), uris)
                : MediaStore.createTrashRequest(getContext().getContentResolver(), uris, true);
            waiting = call;
            waitingCount = uris.size();
            confirm.launch(new IntentSenderRequest.Builder(ask.getIntentSender()).build());
        } catch (RuntimeException e) {
            waiting = null;
            call.reject("Android wouldn't open the delete box.");
        }
    }

    /* ── Picking photos to find ── */

    @PluginMethod
    public void pick(PluginCall call) {
        if (tooOld(call)) return;
        Intent intent;
        if (Build.VERSION.SDK_INT >= 33) {
            intent = new Intent(MediaStore.ACTION_PICK_IMAGES);
            intent.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, Math.min(50, MediaStore.getPickImagesMaxLimit()));
        } else {
            intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "image/*", "video/*" });
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        startActivityForResult(call, intent, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        final List<Uri> uris = new ArrayList<>();
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
            } else if (data.getData() != null) {
                uris.add(data.getData());
            }
        }
        later(call, () -> {
            JSONArray out = new JSONArray();
            for (Uri uri : uris) out.put(fingerprint(uri));
            return new JSObject().put("picked", out);
        });
    }

    private JSONObject fingerprint(Uri uri) throws JSONException {
        String type = getContext().getContentResolver().getType(uri);
        boolean video = type != null && type.startsWith("video/");
        JSONObject o = new JSONObject().put("video", video);
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in != null) {
                java.security.MessageDigest digest = PhotoMath.newDigest();
                byte[] buf = new byte[64 * 1024];
                long size = 0;
                int n;
                while ((n = in.read(buf)) != -1) {
                    digest.update(buf, 0, n);
                    size += n;
                }
                o.put("sha", PhotoMath.hex(digest.digest())).put("size", size);
            }
            if (!video) {
                Bitmap b = store.decode(uri);
                o.put("dhash", PhotoStore.measure(b).getString("dhash"));
                o.put("thumb", PhotoStore.dataUrl(b, 70));
            }
        } catch (IOException | RuntimeException e) {
            o.put("unreadable", true);
        }
        return o;
    }

    /* ── Screen privacy ── */

    /** Blocks screenshots, screen recording and the recent-apps preview while on. */
    @PluginMethod
    public void secure(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }

    /* ── Vault ── */

    private JSObject vaultNow() {
        return new JSObject().put("hasPin", vault.hasPin()).put("open", vault.isOpen()).put("count", vault.count());
    }

    @PluginMethod
    public void vaultStatus(PluginCall call) {
        if (tooOld(call)) return;
        call.resolve(vaultNow());
    }

    @PluginMethod
    public void vaultSetPin(PluginCall call) {
        if (tooOld(call)) return;
        later(call, () -> {
            vault.setPin(call.getString("pin"));
            return vaultNow();
        });
    }

    @PluginMethod
    public void vaultUnlock(PluginCall call) {
        if (tooOld(call)) return;
        later(call, () -> {
            vault.unlock(call.getString("pin"));
            return vaultNow();
        });
    }

    @PluginMethod
    public void vaultLock(PluginCall call) {
        if (tooOld(call)) return;
        vault.lock();
        call.resolve();
    }

    /** items: [{id, video, name, date}]. Returns the ids whose copy was checked and is safe. */
    @PluginMethod
    public void vaultAdd(PluginCall call) {
        if (tooOld(call)) return;
        final JSArray items = call.getArray("items", new JSArray());
        later(call, () -> {
            JSONArray safe = new JSONArray();
            int failed = 0;
            for (int i = 0; i < items.length(); i++) {
                JSONObject o = items.getJSONObject(i);
                boolean video = o.optBoolean("video");
                try {
                    vault.add(PhotoStore.uriFor(o.getLong("id"), video), video, o.optString("name", "photo.jpg"), o.optLong("date"));
                    safe.put(o.getLong("id"));
                } catch (Vault.Locked e) {
                    throw e;
                } catch (Exception e) {
                    failed++;
                }
                notifyListeners("photoScan", new JSObject().put("done", i + 1).put("total", items.length()));
            }
            return new JSObject().put("safe", safe).put("failed", failed);
        });
    }

    @PluginMethod
    public void vaultList(PluginCall call) {
        if (tooOld(call)) return;
        later(call, () -> new JSObject().put("items", vault.list()));
    }

    @PluginMethod
    public void vaultView(PluginCall call) {
        if (tooOld(call)) return;
        later(call, () -> new JSObject().put("url", vault.view(call.getString("key"))));
    }

    @PluginMethod
    public void vaultExport(PluginCall call) {
        if (tooOld(call)) return;
        later(call, () -> {
            vault.export(call.getString("key"));
            return new JSObject();
        });
    }

    @PluginMethod
    public void vaultDelete(PluginCall call) {
        if (tooOld(call)) return;
        later(call, () -> {
            vault.delete(call.getString("key"));
            return vaultNow();
        });
    }
}
