package com.alton.phone;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** AES-GCM for files of any size, in 1 MB pieces so a long video never has to fit in memory. Each
 *  piece is tied to the file's id, its position and whether it is the last, so pieces can't be
 *  swapped, moved between files or cut off without being noticed. No Android classes. */
final class VaultCrypto {

    private static final int PIECE = 1024 * 1024;
    private static final SecureRandom RANDOM = new SecureRandom();

    private VaultCrypto() {}

    private static byte[] tie(String id, long index, boolean last) {
        byte[] name = id.getBytes(java.nio.charset.StandardCharsets.UTF_8);
        return ByteBuffer.allocate(name.length + 9).put(name).putLong(index).put((byte) (last ? 1 : 0)).array();
    }

    /** Read up to a full piece; returns how much was read. */
    private static int fill(InputStream in, byte[] buf) throws IOException {
        int got = 0;
        while (got < buf.length) {
            int n = in.read(buf, got, buf.length - got);
            if (n == -1) break;
            got += n;
        }
        return got;
    }

    /** Encrypts everything from `in` into `out`. Returns the SHA-256 of what was read. */
    static String encrypt(SecretKey key, String id, InputStream in, OutputStream out)
            throws IOException, GeneralSecurityException {
        java.security.MessageDigest digest = PhotoMath.newDigest();
        DataOutputStream data = new DataOutputStream(out);
        byte[] current = new byte[PIECE];
        byte[] next = new byte[PIECE];
        int have = fill(in, current);
        long index = 0;
        while (true) {
            int after = have == PIECE ? fill(in, next) : 0;
            boolean last = after == 0;
            byte[] iv = new byte[12];
            RANDOM.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, iv));
            cipher.updateAAD(tie(id, index, last));
            byte[] sealed = cipher.doFinal(current, 0, have);
            digest.update(current, 0, have);
            data.writeBoolean(last);
            data.writeInt(sealed.length);
            data.write(iv);
            data.write(sealed);
            if (last) break;
            byte[] swap = current;
            current = next;
            next = swap;
            have = after;
            index++;
        }
        data.flush();
        return PhotoMath.hex(digest.digest());
    }

    /** Decrypts into `out` (may be null to just check). Returns the SHA-256 of the plain bytes. */
    static String decrypt(SecretKey key, String id, InputStream in, OutputStream out)
            throws IOException, GeneralSecurityException {
        java.security.MessageDigest digest = PhotoMath.newDigest();
        DataInputStream data = new DataInputStream(in);
        long index = 0;
        while (true) {
            boolean last = data.readBoolean();
            int length = data.readInt();
            if (length < 16 || length > PIECE + 16) throw new EOFException("Damaged vault file");
            byte[] iv = new byte[12];
            data.readFully(iv);
            byte[] sealed = new byte[length];
            data.readFully(sealed);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
            cipher.updateAAD(tie(id, index, last));
            byte[] plain = cipher.doFinal(sealed);
            digest.update(plain);
            if (out != null) out.write(plain);
            if (last) break;
            index++;
        }
        return PhotoMath.hex(digest.digest());
    }
}
