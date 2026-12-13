package com.alton.phone;

import android.content.ContentValues;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.media.ThumbnailUtils;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Size;
import androidx.annotation.RequiresApi;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The private vault: encrypted copies in the app's no-backup storage, so they are never in
 * Android's backup, Alton's backup, the sync or the Gallery. The files are encrypted with a key of
 * their own, which is itself locked by a key held in the Android Keystore and never leaves it.
 * The PIN gates the vault inside Alton. Removing Alton or clearing its data destroys the vault.
 */
@RequiresApi(Build.VERSION_CODES.R)
final class Vault {

    static class Locked extends Exception {
        Locked(String message) {
            super(message);
        }
    }

    private static final String KEY_NAME = "alton-photo-vault";
    private static final int ROUNDS = 120_000;
    private final Context context;
    private final File dir;
    private boolean open;

    Vault(Context context) {
        this.context = context.getApplicationContext();
        this.dir = new File(this.context.getNoBackupFilesDir(), "vault");
    }

    boolean hasPin() {
        return new File(dir, "pin.json").exists();
    }

    boolean isOpen() {
        return open;
    }

    void lock() {
        open = false;
    }

    private void needOpen() throws Locked {
        if (!open) throw new Locked("The vault is locked.");
    }

    /* ── PIN ── */

    private static byte[] hashPin(String pin, byte[] salt) throws GeneralSecurityException {
        PBEKeySpec spec = new PBEKeySpec(pin.toCharArray(), salt, ROUNDS, 256);
        return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
    }

    void setPin(String pin) throws Exception {
        if (hasPin() && !open) throw new Locked("Unlock the vault before changing its PIN.");
        if (pin == null || !pin.matches("\\d{4,10}")) throw new IOException("Use 4 to 10 digits.");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("Couldn't make the vault.");
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        savePin(new JSONObject()
            .put("salt", Base64.encodeToString(salt, Base64.NO_WRAP))
            .put("hash", Base64.encodeToString(hashPin(pin, salt), Base64.NO_WRAP))
            .put("fails", 0)
            .put("until", 0));
        open = true;
    }

    private void savePin(JSONObject o) throws IOException {
        write(new File(dir, "pin.json"), o.toString().getBytes(StandardCharsets.UTF_8));
    }

    /** Wrong guesses are slowed: after five, wait 30 seconds, then twice as long each time. */
    void unlock(String pin) throws Exception {
        JSONObject o = new JSONObject(new String(read(new File(dir, "pin.json")), StandardCharsets.UTF_8));
        long now = System.currentTimeMillis();
        long until = o.optLong("until");
        if (now < until) throw new Locked("Too many wrong PINs. Wait " + ((until - now) / 1000 + 1) + " seconds.");
        byte[] salt = Base64.decode(o.getString("salt"), Base64.NO_WRAP);
        byte[] want = Base64.decode(o.getString("hash"), Base64.NO_WRAP);
        if (!MessageDigest.isEqual(want, hashPin(pin == null ? "" : pin, salt))) {
            int fails = o.optInt("fails") + 1;
            o.put("fails", fails);
            if (fails >= 5) o.put("until", now + 30_000L * (1L << Math.min(10, fails - 5)));
            savePin(o);
            throw new Locked("Wrong PIN.");
        }
        savePin(o.put("fails", 0).put("until", 0));
        open = true;
    }

    /* ── Keys ── */

    private SecretKey keystoreKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_NAME)) return (SecretKey) store.getKey(KEY_NAME, null);
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        maker.init(new KeyGenParameterSpec.Builder(KEY_NAME, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return maker.generateKey();
    }

    /** The key the files are encrypted with, unwrapped by the Keystore key. */
    private SecretKey dataKey() throws Exception {
        File f = new File(dir, "key.bin");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        if (!f.exists()) {
            if (new File(dir, "index.bin").exists()) throw new IOException("The vault's key is missing.");
            byte[] raw = new byte[32];
            new SecureRandom().nextBytes(raw);
            cipher.init(Cipher.ENCRYPT_MODE, keystoreKey());
            byte[] sealed = cipher.doFinal(raw);
            byte[] iv = cipher.getIV();
            write(f, ByteBuffer.allocate(1 + iv.length + sealed.length).put((byte) iv.length).put(iv).put(sealed).array());
            return new SecretKeySpec(raw, "AES");
        }
        ByteBuffer b = ByteBuffer.wrap(read(f));
        byte[] iv = new byte[b.get()];
        b.get(iv);
        byte[] sealed = new byte[b.remaining()];
        b.get(sealed);
        cipher.init(Cipher.DECRYPT_MODE, keystoreKey(), new GCMParameterSpec(128, iv));
        return new SecretKeySpec(cipher.doFinal(sealed), "AES");
    }

    /* ── Files ── */

    private static byte[] read(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    private static void write(File f, byte[] bytes) throws IOException {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(bytes);
            out.getFD().sync();
        }
        if (!tmp.renameTo(f)) throw new IOException("Couldn't save");
    }

    private byte[] plain(SecretKey key, String name, String id) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream in = new FileInputStream(new File(dir, name))) {
            VaultCrypto.decrypt(key, id, in, out);
        }
        return out.toByteArray();
    }

    private void seal(SecretKey key, String name, String id, byte[] bytes) throws Exception {
        File tmp = new File(dir, name + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            VaultCrypto.encrypt(key, id, new ByteArrayInputStream(bytes), out);
            out.getFD().sync();
        }
        if (!tmp.renameTo(new File(dir, name))) throw new IOException("Couldn't save");
    }

    private JSONArray index(SecretKey key) throws Exception {
        if (!new File(dir, "index.bin").exists()) return new JSONArray();
        return new JSONArray(new String(plain(key, "index.bin", "index"), StandardCharsets.UTF_8));
    }

    private void saveIndex(SecretKey key, JSONArray index) throws Exception {
        seal(key, "index.bin", "index", index.toString().getBytes(StandardCharsets.UTF_8));
    }

    /**
     * Copy one picture or video in. It only counts once the encrypted copy has been read back and
     * matches the original exactly; only then may the caller delete the original.
     */
    synchronized void add(Uri source, boolean video, String name, long date) throws Exception {
        needOpen();
        SecretKey key = dataKey();
        String id = UUID.randomUUID().toString();
        File file = new File(dir, id + ".bin");
        boolean kept = false;
        try {
            String wrote;
            try (InputStream in = PhotoStore.original(context, source); FileOutputStream out = new FileOutputStream(file)) {
                wrote = VaultCrypto.encrypt(key, id, in, out);
                out.getFD().sync();
            }
            String readBack;
            try (InputStream in = new FileInputStream(file)) {
                readBack = VaultCrypto.decrypt(key, id, in, null);
            }
            String again;
            try (InputStream in = PhotoStore.original(context, source)) {
                again = PhotoMath.sha256(in);
            }
            if (!wrote.equals(readBack) || !wrote.equals(again)) throw new IOException("The copy didn't match.");
            JSONArray index = index(key);
            for (int i = 0; i < index.length(); i++) {
                JSONObject old = index.getJSONObject(i);
                // Already in the vault, as long as that copy still reads back exactly.
                if (wrote.equals(old.optString("sha")) && readsBack(key, old.getString("key"), wrote)) return;
            }
            try {
                Bitmap thumb = context.getContentResolver().loadThumbnail(source, new Size(200, 200), null);
                ByteArrayOutputStream jpeg = new ByteArrayOutputStream();
                thumb.compress(Bitmap.CompressFormat.JPEG, 70, jpeg);
                seal(key, id + ".thumb", id + ".thumb", jpeg.toByteArray());
            } catch (IOException | RuntimeException e) {
                // No preview is not a reason to refuse the photo.
            }
            index.put(new JSONObject()
                .put("key", id)
                .put("name", name)
                .put("video", video)
                .put("date", date)
                .put("size", file.length())
                .put("sha", wrote));
            saveIndex(key, index);
            kept = true;
        } finally {
            if (!kept && file.exists() && !file.delete()) file.deleteOnExit();
        }
    }

    private boolean readsBack(SecretKey key, String id, String sha) {
        try (InputStream in = new FileInputStream(new File(dir, id + ".bin"))) {
            return sha.equals(VaultCrypto.decrypt(key, id, in, null));
        } catch (IOException | GeneralSecurityException e) {
            return false;
        }
    }

    synchronized JSONArray list() throws Exception {
        needOpen();
        if (!new File(dir, "index.bin").exists()) return new JSONArray();
        SecretKey key = dataKey();
        JSONArray index = index(key);
        for (int i = 0; i < index.length(); i++) {
            JSONObject o = index.getJSONObject(i);
            String id = o.getString("key");
            o.remove("sha");
            if (new File(dir, id + ".thumb").exists()) {
                o.put("thumb", "data:image/jpeg;base64," + Base64.encodeToString(plain(key, id + ".thumb", id + ".thumb"), Base64.NO_WRAP));
            }
        }
        return index;
    }

    private JSONObject entry(JSONArray index, String id) throws JSONException, IOException {
        for (int i = 0; i < index.length(); i++) {
            if (index.getJSONObject(i).getString("key").equals(id)) return index.getJSONObject(i);
        }
        throw new IOException("Not in the vault.");
    }

    /** A picture to look at, decrypted in memory only. */
    synchronized String view(String id) throws Exception {
        needOpen();
        SecretKey key = dataKey();
        if (entry(index(key), id).getBoolean("video")) throw new IOException("Export a video to watch it.");
        byte[] bytes = plain(key, id + ".bin", id);
        Bitmap b = ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes)), (decoder, info, src) -> {
            int w = info.getSize().getWidth();
            int h = info.getSize().getHeight();
            float scale = Math.min(1f, 1600f / Math.max(w, h));
            decoder.setTargetSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
        });
        return PhotoStore.dataUrl(b, 88);
    }

    /** Put a copy back in the Gallery, in Pictures (or Movies) › Alton restored. */
    synchronized void export(String id) throws Exception {
        needOpen();
        SecretKey key = dataKey();
        JSONObject e = entry(index(key), id);
        boolean video = e.getBoolean("video");
        String name = e.getString("name");
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH,
            (video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/Alton restored");
        v.put(MediaStore.MediaColumns.DATE_TAKEN, e.optLong("date"));
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        String type = android.webkit.MimeTypeMap.getSingleton()
            .getMimeTypeFromExtension(name.substring(name.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT));
        v.put(MediaStore.MediaColumns.MIME_TYPE, type != null ? type : video ? "video/mp4" : "image/jpeg");
        Uri made = context.getContentResolver().insert(
            video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
        if (made == null) throw new IOException("Couldn't add it to the Gallery.");
        boolean done = false;
        try {
            try (InputStream in = new FileInputStream(new File(dir, id + ".bin"));
                 OutputStream out = context.getContentResolver().openOutputStream(made)) {
                if (out == null) throw new IOException("Couldn't write the file.");
                VaultCrypto.decrypt(key, id, in, out);
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
            context.getContentResolver().update(made, ready, null, null);
            done = true;
        } finally {
            if (!done) context.getContentResolver().delete(made, null, null);
        }
    }

    synchronized void delete(String id) throws Exception {
        needOpen();
        SecretKey key = dataKey();
        JSONArray index = index(key);
        JSONArray left = new JSONArray();
        boolean found = false;
        for (int i = 0; i < index.length(); i++) {
            JSONObject o = index.getJSONObject(i);
            if (o.getString("key").equals(id)) found = true;
            else left.put(o);
        }
        if (!found) return;
        saveIndex(key, left);
        for (String name : new String[] { id + ".bin", id + ".thumb" }) {
            File f = new File(dir, name);
            if (f.exists() && !f.delete()) throw new IOException("Couldn't delete the file.");
        }
    }

    synchronized int count() {
        File[] files = dir.listFiles((d, n) -> n.endsWith(".bin") && !n.equals("index.bin") && !n.equals("key.bin"));
        return files == null ? 0 : files.length;
    }
}
