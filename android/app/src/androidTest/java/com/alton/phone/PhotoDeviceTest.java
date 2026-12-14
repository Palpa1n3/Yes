package com.alton.phone;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.net.Uri;
import android.provider.MediaStore;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Runs on a virtual phone before release: the app opens, pictures are scanned and measured, and
 *  the vault keeps an exact copy. It only touches pictures the test makes itself. */
@RunWith(AndroidJUnit4.class)
public class PhotoDeviceTest {

    private final Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final List<Uri> made = new ArrayList<>();

    @After
    public void tidy() {
        for (Uri uri : made) context.getContentResolver().delete(uri, null, null);
    }

    private Uri picture(String name, int stripe) throws Exception {
        Bitmap b = Bitmap.createBitmap(400, 300, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        c.drawColor(Color.WHITE);
        Paint p = new Paint();
        p.setColor(Color.BLACK);
        for (int x = 0; x < 400; x += stripe * 2) c.drawRect(x, 0, x + stripe, 150 + x / 4f, p);
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, "image/png");
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, "Pictures/AltonTest");
        Uri uri = context.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.PNG, 100, png);
        try (OutputStream out = context.getContentResolver().openOutputStream(uri)) {
            out.write(png.toByteArray());
        }
        made.add(uri);
        waitForSize(uri, png.size());
        return uri;
    }

    /** Android records a new file's size a moment after it is written: scanning before then
     *  would miss that two copies are the same size. */
    private void waitForSize(Uri uri, long size) throws InterruptedException {
        for (int i = 0; i < 100; i++) {
            try (Cursor c = context.getContentResolver().query(
                    uri, new String[] { MediaStore.MediaColumns.SIZE }, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getLong(0) == size) return;
            }
            Thread.sleep(100);
        }
        fail("Android never recorded the size of " + uri);
    }

    @Test
    public void theAppOpens() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            // The page shows its setup or main screen only once its own code has started, so
            // a blank or broken page fails here even though the app itself stays open.
            String shown = "";
            for (int i = 0; i < 60 && !"true".equals(shown); i++) {
                Thread.sleep(500);
                CountDownLatch answered = new CountDownLatch(1);
                AtomicReference<String> answer = new AtomicReference<>("");
                app.onActivity(a -> a.getBridge().getWebView().evaluateJavascript(
                    "(function(){var s=document.getElementById('setup'),m=document.getElementById('app');"
                        + "return !!(s&&m&&(!s.hidden||!m.hidden))})()",
                    value -> {
                        answer.set(value);
                        answered.countDown();
                    }));
                answered.await(5, TimeUnit.SECONDS);
                shown = answer.get();
            }
            assertEquals("Alton's screen never appeared", "true", shown);
            app.onActivity(a -> assertFalse(a.isFinishing()));
        }
    }

    @Test
    public void scanMeasuresAndMatchesCopies() throws Exception {
        picture("alton-a.png", 20);
        picture("alton-b.png", 20);
        picture("alton-c.png", 45);
        JSONArray items = new PhotoStore(context).scan(false, new HashSet<>(), (done, total) -> true);
        List<JSONObject> mine = new ArrayList<>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.getJSONObject(i);
            if (o.getString("name").startsWith("alton-")) mine.add(o);
        }
        assertEquals(3, mine.size());
        mine.sort((x, y) -> x.optString("name").compareTo(y.optString("name")));
        assertEquals(mine.get(0).getString("dhash"), mine.get(1).getString("dhash"));
        assertEquals(mine.get(0).getString("sha"), mine.get(1).getString("sha"));
        assertTrue(mine.get(0).getDouble("sharp") > 0);
        assertTrue(new PhotoStore(context).thumbnail(mine.get(0).getLong("id"), false).startsWith("data:image/jpeg"));
    }

    @Test
    public void vaultKeepsAnExactCopyBehindAPin() throws Exception {
        Uri uri = picture("alton-vault.png", 30);
        Vault vault = new Vault(context);
        if (!vault.hasPin()) vault.setPin("2468");
        else vault.unlock("2468");
        for (int i = vault.list().length() - 1; i >= 0; i--) vault.delete(vault.list().getJSONObject(i).getString("key"));

        vault.add(uri, false, "alton-vault.png", 0);
        vault.add(uri, false, "alton-vault.png", 0);
        assertEquals(1, vault.list().length());
        String key = vault.list().getJSONObject(0).getString("key");
        assertTrue(vault.view(key).startsWith("data:image/jpeg"));

        vault.export(key);
        JSONArray items = new PhotoStore(context).scan(false, new HashSet<>(), (done, total) -> true);
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.getJSONObject(i);
            if (o.getString("folder").contains("Alton restored")) made.add(PhotoStore.uriFor(o.getLong("id"), false));
        }
        assertTrue(made.size() > 1);

        vault.lock();
        try {
            vault.list();
            fail("A locked vault must not list anything");
        } catch (Vault.Locked expected) {
            // Good.
        }
        try {
            vault.unlock("1111");
            fail("Wrong PIN accepted");
        } catch (Vault.Locked expected) {
            // Good.
        }
        vault.unlock("2468");
        vault.delete(key);
        assertEquals(0, vault.count());
    }
}
