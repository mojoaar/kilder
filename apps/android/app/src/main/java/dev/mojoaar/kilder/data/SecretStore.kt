package dev.mojoaar.kilder.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

interface SessionStore {
    fun get(): String?
    fun save(token: String)
    fun clear()
    fun hadReadError(): Boolean = false
}

class SecretStore(context: Context) : SessionStore {
    private val prefs = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)

    @Volatile
    private var cachedKey: SecretKey? = null
    private var readError = false

    @Synchronized
    override fun get(): String? {
        val raw = prefs.getString(KEY_SESSION, null) ?: return null
        return try {
            val decrypted = decrypt(raw)
            readError = false
            decrypted
        } catch (error: KeyPermanentlyInvalidatedException) {
            Log.w(TAG, "Keystore key invalidated", error)
            onReadFailure()
        } catch (error: AEADBadTagException) {
            Log.w(TAG, "Corrupt ciphertext", error)
            onReadFailure()
        } catch (error: GeneralSecurityException) {
            Log.w(TAG, "Keystore read failed", error)
            onReadFailure()
        } catch (error: IllegalArgumentException) {
            Log.w(TAG, "Malformed secret entry", error)
            onReadFailure()
        }
    }

    @Synchronized
    override fun hadReadError(): Boolean = readError

    @Synchronized
    override fun save(token: String) {
        prefs.edit().putString(KEY_SESSION, encrypt(token)).apply()
        readError = false
    }

    @Synchronized
    override fun clear() {
        prefs.edit().remove(KEY_SESSION).apply()
        readError = false
    }

    private fun onReadFailure(): String? {
        readError = true
        prefs.edit().remove(KEY_SESSION).apply()
        return null
    }

    @Synchronized
    private fun secretKey(): SecretKey {
        cachedKey?.let { return it }
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keyStore.getKey(KEY_ALIAS, null) as? SecretKey)?.let {
            cachedKey = it
            return it
        }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        )
        return generator.generateKey().also { cachedKey = it }
    }

    private fun encrypt(value: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
        val body = Base64.encodeToString(cipher.doFinal(value.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        return "$iv:$body"
    }

    private fun decrypt(raw: String): String {
        val separator = raw.indexOf(':')
        if (separator <= 0) throw IllegalArgumentException("Malformed secret entry")
        val iv = Base64.decode(raw.substring(0, separator), Base64.NO_WRAP)
        val body = Base64.decode(raw.substring(separator + 1), Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
        return String(cipher.doFinal(body), Charsets.UTF_8)
    }

    private companion object {
        const val PREFERENCES_NAME = "kilder_secrets"
        const val KEY_ALIAS = "kilder.secrets.v1"
        const val KEY_SESSION = "sessionToken"
        const val TAG = "KilderSecretStore"
    }
}
