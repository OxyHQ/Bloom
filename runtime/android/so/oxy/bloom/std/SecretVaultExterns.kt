// `stdlib/Bloom/SecretVault.bloom`'s store for the kotlin-compose backend. Each vault has one AES-256-GCM key in the
// AndroidKeyStore, its alias `bloom.vault.<SHA-256 of the vault's name, hex>`: StrongBox where the device has one (else the TEE),
// usable while the device is locked (`setUnlockedDeviceRequired(false)`, so a push handler can open a value in the background),
// with no user authentication; its bytes never leave the key store. Each value is sealed under it with the IV the key store draws
// and additional data that binds the vault's name and the key's (the web's `additionalData`), and written to
// `noBackupFilesDir/bloom-secret-vault/<vault's hash>/<key, base64url>`: version byte 1, the 12-byte IV, the ciphertext and its
// tag. `noBackupFilesDir` is never backed up or moved to another device by Android, so no backup rule is needed (a restored
// copy without its Keystore key could not be opened anyway). Disk and key store work runs on `Dispatchers.IO`, one call at a time.
// The status codes are `SecretVault.bloom`'s: 0 ok, 1 absent, 2 unavailable, 3 unreadable, 4 failed.
package so.oxy.bloom.std

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

private object SecretVaults {
  const val OK = 0L
  const val ABSENT = 1L
  const val UNAVAILABLE = 2L
  const val UNREADABLE = 3L
  const val FAILED = 4L

  private const val KEYSTORE = "AndroidKeyStore"
  private const val TRANSFORMATION = "AES/GCM/NoPadding"
  private const val VERSION: Byte = 1
  private const val IV_BYTES = 12
  private const val TAG_BITS = 128

  /** One call at a time: a first `put` makes one key, and a `wipe` never races a write. */
  val lock = Mutex()

  private fun hash(name: String): String =
    MessageDigest.getInstance("SHA-256").digest(name.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

  private fun alias(vault: String) = "bloom.vault.${hash(vault)}"

  fun dir(vault: String): File = File(File(BloomPlatform.context.noBackupFilesDir, "bloom-secret-vault"), hash(vault))

  private const val NAME_FLAGS = Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP

  fun file(vault: String, key: String): File =
    File(dir(vault), Base64.encodeToString(key.toByteArray(Charsets.UTF_8), NAME_FLAGS))

  fun keyOf(file: File): String? =
    try {
      String(Base64.decode(file.name, NAME_FLAGS), Charsets.UTF_8)
    } catch (_: IllegalArgumentException) {
      null
    }

  /** The web's `additionalData`: `["bloom.secret-vault.v1",vault,key]` as `JSON.stringify` writes it, UTF-8. */
  fun additionalData(vault: String, key: String): ByteArray =
    "[${quote("bloom.secret-vault.v1")},${quote(vault)},${quote(key)}]".toByteArray(Charsets.UTF_8)

  /** `text` as a JSON string, as `JSON.stringify` quotes it (org.json's would escape `/` too). */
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

  fun existingKey(vault: String): SecretKey? = (keystore().getEntry(alias(vault), null) as? KeyStore.SecretKeyEntry)?.secretKey

  fun key(vault: String): SecretKey = existingKey(vault) ?: generate(vault)

  private fun generate(vault: String): SecretKey {
    fun spec(strongBox: Boolean): KeyGenParameterSpec {
      val builder =
        KeyGenParameterSpec.Builder(alias(vault), KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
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
        return generator.generateKey()
      } catch (_: android.security.keystore.StrongBoxUnavailableException) {
        // No StrongBox on this device: the TEE's key store.
      }
    }
    generator.init(spec(strongBox = false))
    return generator.generateKey()
  }

  fun seal(vault: String, key: String, plain: ByteArray): ByteArray {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.ENCRYPT_MODE, key(vault))
    cipher.updateAAD(additionalData(vault, key))
    val sealed = cipher.doFinal(plain)
    val iv = cipher.iv
    check(iv.size == IV_BYTES) { "SecretVault: the key store drew a ${iv.size}-byte IV" }
    return byteArrayOf(VERSION) + iv + sealed
  }

  /** The value, or `null` when it does not open (its key gone, or the file altered). */
  fun open(vault: String, key: String, stored: ByteArray): ByteArray? {
    if (stored.size < 1 + IV_BYTES + TAG_BITS / 8 || stored[0] != VERSION) return null
    val wrapping = existingKey(vault) ?: return null
    return try {
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, wrapping, GCMParameterSpec(TAG_BITS, stored, 1, IV_BYTES))
      cipher.updateAAD(additionalData(vault, key))
      cipher.doFinal(stored, 1 + IV_BYTES, stored.size - 1 - IV_BYTES)
    } catch (_: AEADBadTagException) {
      null
    } catch (_: android.security.keystore.KeyPermanentlyInvalidatedException) {
      null
    }
  }

  /** Writes `bytes` to `file` whole or not at all: a temporary file beside it, then renamed over it. */
  fun write(file: File, bytes: ByteArray) {
    file.parentFile?.mkdirs()
    val temporary = File(file.parentFile, ".${file.name}.tmp")
    temporary.writeBytes(bytes)
    if (!temporary.renameTo(file)) {
      temporary.delete()
      throw java.io.IOException("SecretVault: could not write ${file.name}")
    }
  }

  fun wipe(vault: String) {
    dir(vault).deleteRecursively()
    val store = keystore()
    if (store.containsAlias(alias(vault))) store.deleteEntry(alias(vault))
  }

  fun failure(error: Throwable): Long =
    when (error) {
      is java.security.KeyStoreException, is java.security.NoSuchAlgorithmException, is java.security.NoSuchProviderException -> UNAVAILABLE
      else -> FAILED
    }
}

private suspend fun <T> vaultCall(failed: (Long) -> T, work: () -> T): T =
  withContext(Dispatchers.IO) {
    SecretVaults.lock.withLock {
      try {
        work()
      } catch (error: kotlinx.coroutines.CancellationException) {
        throw error
      } catch (error: Exception) {
        failed(SecretVaults.failure(error))
      }
    }
  }

/** `policy` is `thisDeviceOnly`, the only one: every value here is this device's alone. */
@Suppress("UNUSED_PARAMETER")
internal suspend fun secretVaultPut(vault: String, key: String, bytes: List<Long>, policy: String): Long =
  vaultCall({ it }) {
    val plain = ByteArray(bytes.size) { (bytes[it] and 0xff).toByte() }
    try {
      SecretVaults.write(SecretVaults.file(vault, key), SecretVaults.seal(vault, key, plain))
    } finally {
      plain.fill(0)
    }
    SecretVaults.OK
  }

internal suspend fun secretVaultGet(vault: String, key: String): List<Long> =
  vaultCall({ listOf(it) }) {
    val file = SecretVaults.file(vault, key)
    if (!file.isFile) return@vaultCall listOf(SecretVaults.ABSENT)
    val plain = SecretVaults.open(vault, key, file.readBytes()) ?: return@vaultCall listOf(SecretVaults.UNREADABLE)
    val out = ArrayList<Long>(plain.size + 1)
    out.add(SecretVaults.OK)
    for (byte in plain) out.add((byte.toInt() and 0xff).toLong())
    plain.fill(0)
    out
  }

internal suspend fun secretVaultDelete(vault: String, key: String): Long =
  vaultCall({ it }) {
    val file = SecretVaults.file(vault, key)
    if (file.exists() && !file.delete()) SecretVaults.FAILED else SecretVaults.OK
  }

internal suspend fun secretVaultWipe(vault: String): Long =
  vaultCall({ it }) {
    SecretVaults.wipe(vault)
    SecretVaults.OK
  }

internal suspend fun secretVaultKeys(vault: String): List<String> =
  vaultCall({ listOf(it.toString()) }) {
    val names =
      SecretVaults.dir(vault).listFiles().orEmpty().filter { it.isFile && !it.name.startsWith(".") }.mapNotNull {
        SecretVaults.keyOf(it)
      }
    listOf(SecretVaults.OK.toString()) + names.sorted()
  }
