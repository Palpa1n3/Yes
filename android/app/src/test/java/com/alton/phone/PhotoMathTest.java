package com.alton.phone;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Arrays;
import java.util.Random;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.Test;

public class PhotoMathTest {

    private static int[] stripes(int w, int h, int width) {
        int[] g = new int[w * h];
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) g[y * w + x] = (x / width) % 2 == 0 ? 20 : 220;
        return g;
    }

    @Test
    public void fingerprintIsStableAcrossSizes() {
        int[] small = new int[90 * 80];
        int[] big = new int[180 * 160];
        for (int y = 0; y < 80; y++) for (int x = 0; x < 90; x++) small[y * 90 + x] = 255 - x * 2;
        for (int y = 0; y < 160; y++) for (int x = 0; x < 180; x++) big[y * 180 + x] = 255 - x;
        assertEquals("ffffffffffffffff", PhotoMath.dHash(small, 90, 80));
        assertEquals(PhotoMath.dHash(small, 90, 80), PhotoMath.dHash(big, 180, 160));
    }

    @Test
    public void sharpEdgesScoreHigherThanFlat() {
        int[] flat = new int[64 * 64];
        Arrays.fill(flat, 100);
        assertEquals(0, PhotoMath.sharpness(flat, 64, 64)[0], 0.001);
        assertTrue(PhotoMath.sharpness(stripes(64, 64, 2), 64, 64)[0] > 60);
        assertEquals(100, PhotoMath.brightness(flat), 0.001);
    }

    private static byte[] seal(SecretKey key, String id, byte[] plain) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        VaultCrypto.encrypt(key, id, new ByteArrayInputStream(plain), out);
        return out.toByteArray();
    }

    @Test
    public void vaultRoundTripsEverySizeAndRefusesTampering() throws Exception {
        SecretKey key = new SecretKeySpec(new byte[32], "AES");
        Random random = new Random(1);
        for (int size : new int[] { 0, 10, 1024 * 1024, 1024 * 1024 + 1, 2 * 1024 * 1024 + 500 }) {
            byte[] plain = new byte[size];
            random.nextBytes(plain);
            byte[] sealed = seal(key, "a", plain);
            ByteArrayOutputStream back = new ByteArrayOutputStream();
            String sha = VaultCrypto.decrypt(key, "a", new ByteArrayInputStream(sealed), back);
            assertArrayEquals(plain, back.toByteArray());
            assertEquals(PhotoMath.sha256(new ByteArrayInputStream(plain)), sha);
        }
        byte[] plain = new byte[2 * 1024 * 1024];
        byte[] sealed = seal(key, "a", plain);
        assertNotEquals(sealed[40], (byte) (sealed[40] ^ 1));
        byte[] flipped = sealed.clone();
        flipped[40] ^= 1;
        refused(key, "a", flipped);
        refused(key, "b", sealed);
        refused(key, "a", Arrays.copyOf(sealed, 1024 * 1024 + 33));
    }

    private static void refused(SecretKey key, String id, byte[] sealed) {
        try {
            VaultCrypto.decrypt(key, id, new ByteArrayInputStream(sealed), null);
            fail("Should have been refused");
        } catch (Exception expected) {
            // Damaged, moved or cut short.
        }
    }
}
