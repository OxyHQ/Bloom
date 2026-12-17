// `stdlib/Bloom/IsolatedKey.bloom`'s keys for the kotlin-compose backend. Each key is one AES-256-GCM key in the AndroidKeyStore,
// its alias `bloom.key.<SHA-256 of the key's name, hex>`: made there (StrongBox where the device has one, else the TEE), or imported
// with `KeyProtection`, usable while the device is locked and with no user authentication; its bytes never leave the key store. A
// sealed value is version byte 1, the 12-byte IV the key store draws, the ciphertext and its tag, with additional data that binds
// the key's name and the caller's context (the web's `isolatedKeyAdditionalData`). Key store work runs on `Dispatchers.IO`, one
// call at a time. The status codes are `IsolatedKey.bloom`'s: 0 ok, 1 absent, 2 unavailable, 3 wrong key, 4 failed, 5 exists,
// 6 invalid value.
package so.oxy.bloom.std

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.security.keystore.KeyProtection
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

private object IsolatedKeys {
  const val OK = 0L
  const val ABSENT = 1L
  const val UNAVAILABLE = 2L
  const val WRONG_KEY = 3L
  const val FAILED = 4L
  const val EXISTS = 5L
  const val INVALID_VALUE = 6L

  private const val KEYSTORE = "AndroidKeyStore"
  private const val TRANSFORMATION = "AES/GCM/NoPadding"
  private const val VERSION: Byte = 1
  private const val IV_BYTES = 12
  private const val TAG_BITS = 128

  /** One call at a time: a first `create` makes one key. */
  val lock = Mutex()

  /** A failure answered as its code. */
  class Failure(val code: Long) : Exception()

  private fun alias(name: String): String =
    "bloom.key." + MessageDigest.getInstance("SHA-256").digest(name.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

  /** `["bloom.isolated-key.v1",name,context]` as `JSON.stringify` writes it, UTF-8. */
  fun additionalData(name: String, context: String): ByteArray =
    "[${quote("bloom.isolated-key.v1")},${quote(name)},${quote(context)}]".toByteArray(Charsets.UTF_8)

  private fun quote(text: String): String {
    val out = StringBuilder(text.length + 2).append('"')
    for (c in text) {
      when (c) {
        '"' -> out.append("\\\"")
        '\\' -> out.append("\\\\")
        '\b' -> out.append("\\b")
        '\u000c' -> out.append("\\f")
        '\n' -> out.append("\\n")
        '\r' -> out.append("\\r")
        '\t' -> out.append("\\t")
        else -> if (c < ' ') out.append("\\u%04x".format(c.code)) else out.append(c)
      }
    }
    return out.append('"').toString()
  }

  private fun keystore(): KeyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }

  fun existing(name: String): SecretKey? = (keystore().getEntry(alias(name), null) as? KeyStore.SecretKeyEntry)?.secretKey

  fun key(name: String): SecretKey = existing(name) ?: throw Failure(ABSENT)

  fun create(name: String) {
    if (existing(name) != null) return
    fun spec(strongBox: Boolean): KeyGenParameterSpec {
      val builder =
        KeyGenParameterSpec.Builder(alias(name), KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
          .setKeySize(256)
          .setUserAuthenticationRequired(false)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        builder.setUnlockedDeviceRequired(false)
        if (strongBox) builder.setIsStrongBoxBacked(true)
      }
      return builder.build()
    }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      try {
        generator.init(spec(strongBox = true))
        generator.generateKey()
        return
      } catch (_: android.security.keystore.StrongBoxUnavailableException) {
        // No StrongBox on this device: the TEE's key store.
      }
    }
    generator.init(spec(strongBox = false))
    generator.generateKey()
  }

  fun importRaw(name: String, raw: ByteArray) {
    if (raw.size != 32) throw Failure(INVALID_VALUE)
    if (existing(name) != null) throw Failure(EXISTS)
    val protection =
      KeyProtection.Builder(KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setUserAuthenticationRequired(false)
        .build()
    keystore().setEntry(alias(name), KeyStore.SecretKeyEntry(SecretKeySpec(raw, "AES")), protection)
  }

  fun seal(name: String, context: String, plain: ByteArray): ByteArray {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.ENCRYPT_MODE, key(name))
    cipher.updateAAD(additionalData(name, context))
    val sealed = cipher.doFinal(plain)
    val iv = cipher.iv
    check(iv.size == IV_BYTES) { "IsolatedKey: the key store drew a ${iv.size}-byte IV" }
    return byteArrayOf(VERSION) + iv + sealed
  }

  fun open(name: String, context: String, stored: ByteArray): ByteArray {
    val key = key(name)
    if (stored.size < 1 + IV_BYTES + TAG_BITS / 8 || stored[0] != VERSION) throw Failure(WRONG_KEY)
    return try {
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, stored, 1, IV_BYTES))
      cipher.updateAAD(additionalData(name, context))
      cipher.doFinal(stored, 1 + IV_BYTES, stored.size - 1 - IV_BYTES)
    } catch (_: AEADBadTagException) {
      throw Failure(WRONG_KEY)
    } catch (_: android.security.keystore.KeyPermanentlyInvalidatedException) {
      throw Failure(WRONG_KEY)
    }
  }

  fun delete(name: String) {
    val store = keystore()
    if (store.containsAlias(alias(name))) store.deleteEntry(alias(name))
  }

  fun failure(error: Throwable): Long =
    when (error) {
      is Failure -> error.code
      is java.security.KeyStoreException, is java.security.NoSuchAlgorithmException, is java.security.NoSuchProviderException -> UNAVAILABLE
      else -> FAILED
    }
}

private suspend fun <T> keyCall(failed: (Long) -> T, work: () -> T): T =
  withContext(Dispatchers.IO) {
    IsolatedKeys.lock.withLock {
      try {
        work()
      } catch (error: kotlinx.coroutines.CancellationException) {
        throw error
      } catch (error: Exception) {
        failed(IsolatedKeys.failure(error))
      }
    }
  }

private fun bytesOf(values: List<Long>): ByteArray = ByteArray(values.size) { (values[it] and 0xff).toByte() }

private fun withCode(bytes: ByteArray): List<Long> {
  val out = ArrayList<Long>(bytes.size + 1)
  out.add(IsolatedKeys.OK)
  for (byte in bytes) out.add((byte.toInt() and 0xff).toLong())
  return out
}

internal suspend fun isolatedKeyState(name: String): Long =
  keyCall({ it }) { if (IsolatedKeys.existing(name) != null) IsolatedKeys.OK else IsolatedKeys.ABSENT }

internal suspend fun isolatedKeyCreate(name: String): Long =
  keyCall({ it }) {
    IsolatedKeys.create(name)
    IsolatedKeys.OK
  }

internal suspend fun isolatedKeyImport(name: String, bytes: List<Long>): Long =
  keyCall({ it }) {
    val raw = bytesOf(bytes)
    try {
      IsolatedKeys.importRaw(name, raw)
    } finally {
      raw.fill(0)
    }
    IsolatedKeys.OK
  }

internal suspend fun isolatedKeySeal(name: String, bytes: List<Long>, context: String): List<Long> =
  keyCall({ listOf(it) }) {
    val plain = bytesOf(bytes)
    try {
      withCode(IsolatedKeys.seal(name, context, plain))
    } finally {
      plain.fill(0)
    }
  }

internal suspend fun isolatedKeyOpen(name: String, sealed: List<Long>, context: String): List<Long> =
  keyCall({ listOf(it) }) {
    val plain = IsolatedKeys.open(name, context, bytesOf(sealed))
    val out = withCode(plain)
    plain.fill(0)
    out
  }

internal suspend fun isolatedKeyDelete(name: String): Long =
  keyCall({ it }) {
    IsolatedKeys.delete(name)
    IsolatedKeys.OK
  }
