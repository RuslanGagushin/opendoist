package app.opendoist.client.widget;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Encrypts the API token with a key that never leaves the Android Keystore. Some devices have a
 * broken Keystore: then seal() returns null and the caller keeps the value as it is, private to
 * the app and out of backups.
 */
public final class TokenVault {
    private static final String KEY = "opendoist_token";
    private static final String PREFIX = "v1:";
    private static final int IV_BYTES = 12;

    private TokenVault() {}

    static boolean sealed(String value) {
        return value != null && value.startsWith(PREFIX);
    }

    /** The value encrypted, or null when this device cannot do it and read it back. */
    public static synchronized String seal(String value) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(true));
            byte[] iv = cipher.getIV();
            byte[] text = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] all = new byte[iv.length + text.length];
            System.arraycopy(iv, 0, all, 0, iv.length);
            System.arraycopy(text, 0, all, iv.length, text.length);
            String out = PREFIX + Base64.encodeToString(all, Base64.NO_WRAP);
            return iv.length == IV_BYTES && value.equals(open(out)) ? out : null;
        } catch (Exception e) {
            Log.w("OpenDoist", "The Keystore cannot encrypt", e);
            return null;
        }
    }

    /** The value seal() was given; as it is when it was never sealed; null when it can no longer be read. */
    public static synchronized String open(String value) {
        if (!sealed(value)) return value;
        try {
            byte[] all = Base64.decode(value.substring(PREFIX.length()), Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, all, 0, IV_BYTES));
            return new String(cipher.doFinal(all, IV_BYTES, all.length - IV_BYTES), StandardCharsets.UTF_8);
        } catch (Exception e) {
            Log.w("OpenDoist", "The Keystore cannot decrypt", e);
            return null;
        }
    }

    private static SecretKey key(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(KEY, null);
        if (key != null || !create) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return generator.generateKey();
    }
}
