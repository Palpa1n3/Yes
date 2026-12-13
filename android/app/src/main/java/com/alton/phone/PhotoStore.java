package com.alton.phone;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Size;
import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Reads the phone's pictures and videos and measures them. Everything stays on the phone: the
 *  only files written are in no-backup storage, which Android never copies off the device. */
@RequiresApi(Build.VERSION_CODES.R)
final class PhotoStore {

    interface Progress {
        boolean tick(int done, int total);
    }

    private static final int EDGE = 256;
    private final Context context;

    PhotoStore(Context context) {
        this.context = context.getApplicationContext();
    }

    static Uri uriFor(long id, boolean video) {
        return ContentUris.withAppendedId(
            video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            id
        );
    }

    /** The untouched file, location details and all, when Android lets us have it. */
    static InputStream original(Context c, Uri uri) throws IOException {
        Uri from = uri;
        if (ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_MEDIA_LOCATION) == PackageManager.PERMISSION_GRANTED) {
            from = MediaStore.setRequireOriginal(uri);
        }
        InputStream in;
        try {
            in = c.getContentResolver().openInputStream(from);
        } catch (UnsupportedOperationException | SecurityException e) {
            in = c.getContentResolver().openInputStream(uri);
        }
        if (in == null) throw new IOException("Couldn't open the file");
        return in;
    }

    static int[] grey(Bitmap bitmap) {
        Bitmap soft = bitmap.getConfig() == Bitmap.Config.ARGB_8888 ? bitmap : bitmap.copy(Bitmap.Config.ARGB_8888, false);
        int w = soft.getWidth();
        int h = soft.getHeight();
        int[] px = new int[w * h];
        soft.getPixels(px, 0, w, 0, 0, w, h);
        for (int i = 0; i < px.length; i++) {
            int p = px[i];
            px[i] = (((p >> 16) & 255) * 299 + ((p >> 8) & 255) * 587 + (p & 255) * 114) / 1000;
        }
        return px;
    }

    static JSONObject measure(Bitmap bitmap) throws JSONException {
        int w = bitmap.getWidth();
        int h = bitmap.getHeight();
        int[] g = grey(bitmap);
        double[] sharp = PhotoMath.sharpness(g, w, h);
        return new JSONObject()
            .put("dhash", PhotoMath.dHash(g, w, h))
            .put("sharp", Math.round(sharp[0]))
            .put("detail", Math.round(sharp[1] * 1000) / 1000.0)
            .put("bright", Math.round(PhotoMath.brightness(g)));
    }

    /** A picture from any address (used for photos you pick), no bigger than 256 pixels. */
    Bitmap decode(Uri uri) throws IOException {
        return ImageDecoder.decodeBitmap(
            ImageDecoder.createSource(context.getContentResolver(), uri),
            (decoder, info, source) -> {
                int w = info.getSize().getWidth();
                int h = info.getSize().getHeight();
                float scale = Math.min(1f, (float) EDGE / Math.max(w, h));
                decoder.setTargetSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            }
        );
    }

    private Cursor query(boolean withTrashed) {
        Bundle args = new Bundle();
        args.putString(
            ContentResolver.QUERY_ARG_SQL_SELECTION,
            MediaStore.Files.FileColumns.MEDIA_TYPE + " IN (" +
            MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE + "," + MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO + ")"
        );
        args.putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, withTrashed ? MediaStore.MATCH_INCLUDE : MediaStore.MATCH_EXCLUDE);
        String[] columns = {
            MediaStore.MediaColumns._ID,
            MediaStore.Files.FileColumns.MEDIA_TYPE,
            MediaStore.MediaColumns.RELATIVE_PATH,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.OWNER_PACKAGE_NAME,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_TAKEN,
            MediaStore.MediaColumns.DATE_MODIFIED,
            MediaStore.MediaColumns.IS_FAVORITE,
            MediaStore.MediaColumns.IS_TRASHED,
        };
        return context.getContentResolver().query(MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL), columns, args, null);
    }

    /**
     * Every picture and video. An exact fingerprint is worked out only where it can matter: two
     * files of the same size, or a size the caller is looking for.
     */
    synchronized JSONArray scan(boolean withTrashed, Set<Long> wantedSizes, Progress progress)
            throws JSONException, IOException {
        List<JSONObject> items = new ArrayList<>();
        Map<Long, Integer> sizes = new HashMap<>();
        Map<Long, Long> changed = new HashMap<>();
        try (Cursor c = query(withTrashed)) {
            while (c != null && c.moveToNext()) {
                long id = c.getLong(0);
                boolean video = c.getInt(1) == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO;
                long size = c.getLong(5);
                long taken = c.getLong(6);
                long modified = c.getLong(7);
                JSONObject o = new JSONObject()
                    .put("id", id)
                    .put("video", video)
                    .put("folder", c.getString(2) == null ? "" : c.getString(2))
                    .put("name", c.getString(3) == null ? "" : c.getString(3))
                    .put("size", size)
                    .put("date", taken > 0 ? taken : modified * 1000);
                if (c.getString(4) != null) o.put("owner", c.getString(4));
                if (c.getInt(8) == 1) o.put("favourite", true);
                if (c.getInt(9) == 1) o.put("trashed", true);
                items.add(o);
                changed.put(id, modified);
                sizes.put(size, sizes.containsKey(size) ? sizes.get(size) + 1 : 1);
            }
        }

        JSONObject cache = readCache();
        JSONObject fresh = new JSONObject();
        JSONArray out = new JSONArray();
        int done = 0;
        for (JSONObject o : items) {
            long id = o.getLong("id");
            boolean video = o.getBoolean("video");
            long size = o.getLong("size");
            String key = id + ":" + size + ":" + changed.get(id);
            JSONObject known = cache.optJSONObject(key);
            if (known == null) known = new JSONObject();
            Uri uri = uriFor(id, video);
            if (!video && !known.has("dhash")) {
                try {
                    Bitmap thumb = context.getContentResolver().loadThumbnail(uri, new Size(EDGE, EDGE), null);
                    JSONObject m = measure(thumb);
                    for (String k : new String[] { "dhash", "sharp", "detail", "bright" }) known.put(k, m.get(k));
                } catch (IOException | RuntimeException e) {
                    // A broken or unreadable picture is listed without measurements.
                }
            }
            boolean sameSize = sizes.get(size) > 1 || wantedSizes.contains(size);
            if (sameSize && !known.has("sha")) {
                try (InputStream in = original(context, uri)) {
                    known.put("sha", PhotoMath.sha256(in));
                } catch (IOException | RuntimeException e) {
                    // Unreadable: it just can't be matched exactly.
                }
            }
            if (known.length() > 0) fresh.put(key, known);
            for (String k : new String[] { "dhash", "sharp", "detail", "bright", "sha" }) {
                if (known.has(k)) o.put(k, known.get(k));
            }
            out.put(o);
            done++;
            if (done % 25 == 0 || done == items.size()) {
                if (!progress.tick(done, items.size())) break;
            }
        }
        writeCache(fresh);
        return out;
    }

    /** A small preview for the lists, as a data URL. */
    String thumbnail(long id, boolean video) throws IOException {
        return thumbnail(id, video, 200);
    }

    String thumbnail(long id, boolean video, int edge) throws IOException {
        int px = Math.max(100, Math.min(900, edge));
        Bitmap b = context.getContentResolver().loadThumbnail(uriFor(id, video), new Size(px, px), null);
        return dataUrl(b, 70);
    }

    static String dataUrl(Bitmap b, int quality) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, quality, bytes);
        return "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
    }

    /* ── Small private files (never backed up) ── */

    private File file(String name) {
        return new File(context.getNoBackupFilesDir(), name);
    }

    private String readText(String name) {
        File f = file(name);
        if (!f.exists()) return null;
        try (InputStream in = new FileInputStream(f)) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) bytes.write(buf, 0, n);
            return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }

    private void writeText(String name, String text) throws IOException {
        File tmp = file(name + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
        if (!tmp.renameTo(file(name))) throw new IOException("Couldn't save");
    }

    private JSONObject readCache() {
        try {
            String text = readText("photo-scan.json");
            return text == null ? new JSONObject() : new JSONObject(text);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private void writeCache(JSONObject cache) {
        try {
            writeText("photo-scan.json", cache.toString());
        } catch (IOException e) {
            // Only a speed-up: the next scan works it out again.
        }
    }

    /** Things you chose to keep, so they aren't suggested again. */
    synchronized Set<String> kept() {
        Set<String> out = new HashSet<>();
        try {
            String text = readText("photo-kept.json");
            if (text == null) return out;
            JSONArray a = new JSONArray(text);
            for (int i = 0; i < a.length(); i++) out.add(a.getString(i));
        } catch (JSONException e) {
            out.clear();
        }
        return out;
    }

    synchronized void keep(Set<String> keys, boolean clear) throws IOException {
        Set<String> all = clear ? new HashSet<>() : kept();
        all.addAll(keys);
        writeText("photo-kept.json", new JSONArray(all).toString());
    }
}
