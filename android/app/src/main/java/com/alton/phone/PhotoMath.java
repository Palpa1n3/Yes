package com.alton.phone;

import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** Measurements taken from a picture, all worked out on the phone. No Android classes, so it can
 *  be unit tested. */
final class PhotoMath {

    private PhotoMath() {}

    /** Average the pixels of a grey picture down to w2 x h2. */
    static int[] shrink(int[] grey, int w, int h, int w2, int h2) {
        int[] out = new int[w2 * h2];
        for (int y = 0; y < h2; y++) {
            int y0 = y * h / h2;
            int y1 = Math.max(y0 + 1, (y + 1) * h / h2);
            for (int x = 0; x < w2; x++) {
                int x0 = x * w / w2;
                int x1 = Math.max(x0 + 1, (x + 1) * w / w2);
                long sum = 0;
                for (int j = y0; j < y1; j++)
                    for (int i = x0; i < x1; i++) sum += grey[Math.min(h - 1, j) * w + Math.min(w - 1, i)];
                out[y * w2 + x] = (int) (sum / ((long) (y1 - y0) * (x1 - x0)));
            }
        }
        return out;
    }

    /** 64-bit "difference hash": is each pixel brighter than the one to its right? */
    static String dHash(int[] grey, int w, int h) {
        int[] s = shrink(grey, w, h, 9, 8);
        long bits = 0;
        for (int y = 0; y < 8; y++)
            for (int x = 0; x < 8; x++) bits = (bits << 1) | (s[y * 9 + x] > s[y * 9 + x + 1] ? 1L : 0L);
        String hex = Long.toHexString(bits);
        StringBuilder out = new StringBuilder();
        for (int i = hex.length(); i < 16; i++) out.append('0');
        return out.append(hex).toString();
    }

    static double brightness(int[] grey) {
        long sum = 0;
        for (int v : grey) sum += v;
        return grey.length == 0 ? 0 : (double) sum / grey.length;
    }

    /** [variance of the Laplacian (low = blurry), share of pixels on an edge]. */
    static double[] sharpness(int[] grey, int w, int h) {
        if (w < 3 || h < 3) return new double[] { 0, 0 };
        double sum = 0;
        double squares = 0;
        int edges = 0;
        int n = 0;
        for (int y = 1; y < h - 1; y++) {
            for (int x = 1; x < w - 1; x++) {
                int i = y * w + x;
                int l = grey[i - 1] + grey[i + 1] + grey[i - w] + grey[i + w] - 4 * grey[i];
                sum += l;
                squares += (double) l * l;
                if (Math.abs(l) > 20) edges++;
                n++;
            }
        }
        double mean = sum / n;
        return new double[] { squares / n - mean * mean, (double) edges / n };
    }

    /** SHA-256 of a whole stream, as hex. */
    static String sha256(InputStream in) throws IOException {
        MessageDigest digest = newDigest();
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) != -1) digest.update(buf, 0, n);
        return hex(digest.digest());
    }

    static MessageDigest newDigest() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String hex(byte[] bytes) {
        StringBuilder s = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) s.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        return s.toString();
    }
}
