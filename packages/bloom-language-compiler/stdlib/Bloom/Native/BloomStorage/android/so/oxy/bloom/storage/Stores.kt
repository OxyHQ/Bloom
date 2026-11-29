// Bloom's native storage module: its three stores.
package so.oxy.bloom.storage

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.database.sqlite.SQLiteStatement
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.io.File
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONArray
import org.json.JSONObject

/** A store's strings: `(name, key) -> value`; a `null` value removes the key. */
internal interface Store {
  fun get(name: String, key: String): String?

  fun set(name: String, key: String, value: String?)

  fun keys(name: String): List<String>
}

/**
 * `kv`: one SQLite table, `(name, key) -> value`, with its statements compiled once. Its
 * file is the one a `--with-expo` build kept the same table in, when there is one
 * ([databaseFile]).
 */
internal class KeyValueStore(context: Context) : Store {
  private val helper =
    object : SQLiteOpenHelper(context, databaseFile(context, "bloom-kv.db").path, null, 1) {
      override fun onConfigure(db: SQLiteDatabase) {
        db.enableWriteAheadLogging()
      }

      override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
          "CREATE TABLE IF NOT EXISTS bloom_kv (name TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (name, key))"
        )
      }

      override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
    }
  private val db: SQLiteDatabase by lazy { helper.writableDatabase }
  private val read: SQLiteStatement by lazy {
    db.compileStatement("SELECT value FROM bloom_kv WHERE name = ? AND key = ?")
  }
  private val write: SQLiteStatement by lazy {
    db.compileStatement("INSERT OR REPLACE INTO bloom_kv (name, key, value) VALUES (?, ?, ?)")
  }
  private val delete: SQLiteStatement by lazy {
    db.compileStatement("DELETE FROM bloom_kv WHERE name = ? AND key = ?")
  }

  @Synchronized
  override fun get(name: String, key: String): String? {
    read.bindString(1, name)
    read.bindString(2, key)
    return try {
      read.simpleQueryForString()
    } catch (_: android.database.sqlite.SQLiteDoneException) {
      null
    } finally {
      read.clearBindings()
    }
  }

  @Synchronized
  override fun set(name: String, key: String, value: String?) {
    val statement = if (value == null) delete else write
    statement.bindString(1, name)
    statement.bindString(2, key)
    if (value != null) statement.bindString(3, value)
    statement.execute()
    statement.clearBindings()
  }

  @Synchronized
  override fun keys(name: String): List<String> =
    db.rawQuery("SELECT key FROM bloom_kv WHERE name = ? ORDER BY key", arrayOf(name)).use { cursor ->
      buildList { while (cursor.moveToNext()) add(cursor.getString(0)) }
    }

  fun close() = helper.close()
}

/**
 * `secure`: each secret AES-256-GCM encrypted under one key the Android Keystore generates
 * and never releases, stored (IV and ciphertext, base64) in a private preferences file.
 * The keystore can only decrypt on this device, for this app.
 *
 * The first use takes over the secrets a `--with-expo` build of this app kept in
 * expo-secure-store ([importExpo]), so moving an app from Expo's modules to Bloom's keeps
 * its users signed in.
 */
internal class SecureStore(private val context: Context) : Store {
  private val prefs = context.getSharedPreferences("bloom.secure", Context.MODE_PRIVATE)
  private val key: SecretKey by lazy { keystoreKey() }
  private val imported: Boolean by lazy {
    importExpo()
    true
  }

  private fun slot(name: String, key: String) = "${encode(name)}/${encode(key)}"

  override fun get(name: String, key: String): String? {
    check(imported)
    val stored = prefs.getString(slot(name, key), null) ?: return null
    val bytes = Base64.decode(stored, Base64.NO_WRAP)
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.DECRYPT_MODE, this.key, GCMParameterSpec(128, bytes, 0, IV_BYTES))
    return String(cipher.doFinal(bytes, IV_BYTES, bytes.size - IV_BYTES), Charsets.UTF_8)
  }

  override fun set(name: String, key: String, value: String?) {
    check(imported)
    if (value == null) {
      prefs.edit().remove(slot(name, key)).commit()
      return
    }
    prefs.edit().putString(slot(name, key), seal(value)).commit()
  }

  override fun keys(name: String): List<String> {
    check(imported)
    val prefix = "${encode(name)}/"
    return prefs.all.keys.filter { it.startsWith(prefix) }.map { decode(it.removePrefix(prefix)) }.sorted()
  }

  /** `value` encrypted under the keystore's key: its IV, then its ciphertext, in base64. */
  private fun seal(value: String): String {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.ENCRYPT_MODE, this.key)
    return Base64.encodeToString(cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
  }

  /**
   * Copies, once, the secrets `runtime.ts`'s `secureStorage` kept in expo-secure-store: each
   * store's key list under `bloom.<name>` and each secret under `bloom.<name>.<key>` (name and
   * key as UTF-8 hex), in expo-secure-store's preferences file `SecureStore` as
   * `key_v1-<that>`, each a JSON item (`ct`, `iv`, `tlen`) sealed with AES-GCM under the
   * keystore key `AES/GCM/NoPadding:key_v1:keystoreUnauthenticated`. As there, a secret
   * counts only while its store's list names it. Each copied entry then leaves Expo's file,
   * so a secret removed here never comes back; one that cannot be decrypted (its key gone
   * with a reinstall) stays where it is and is not read again. A secret this store already
   * holds (written by a Bloom build that ran before this import existed) is kept.
   */
  private fun importExpo() {
    if (prefs.contains(IMPORTED)) return
    val expo = context.getSharedPreferences(EXPO_PREFERENCES, Context.MODE_PRIVATE)
    val entries = expo.all
    val copied = ArrayList<String>()
    val edit = prefs.edit()
    for ((entry, sealed) in entries) {
      if (!entry.startsWith(EXPO_PREFIX) || sealed !is String) continue
      val hexName = entry.removePrefix(EXPO_PREFIX)
      if ('.' in hexName) continue
      val name = unhex(hexName) ?: continue
      val list = expoOpen(sealed)?.let(::stringList) ?: continue
      copied += entry
      for (key in list) {
        val secretEntry = "$entry.${hex(key)}"
        // A secret this store already has is newer than Expo's copy.
        if (!prefs.contains(slot(name, key))) {
          val secret = (entries[secretEntry] as? String)?.let(::expoOpen) ?: continue
          edit.putString(slot(name, key), seal(secret))
        }
        copied += secretEntry
      }
    }
    if (!edit.putBoolean(IMPORTED, true).commit()) return
    if (copied.isNotEmpty()) expo.edit().apply { copied.forEach(::remove) }.commit()
  }

  /** An expo-secure-store item's plaintext, or `null` when it is not one this device can open. */
  private fun expoOpen(stored: String): String? =
    try {
      val item = JSONObject(stored)
      if (item.optString("scheme") != "aes" || item.optBoolean("requireAuthentication")) {
        null
      } else {
        val service = item.optString("keystoreAlias").ifEmpty { EXPO_SERVICE }
        val alias =
          if (item.optBoolean("usesKeystoreSuffix")) "$TRANSFORMATION:$service:keystoreUnauthenticated"
          else "$TRANSFORMATION:$service"
        val keystore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        (keystore.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.let { entry ->
          val cipher = Cipher.getInstance(TRANSFORMATION)
          val iv = Base64.decode(item.getString("iv"), Base64.DEFAULT)
          cipher.init(Cipher.DECRYPT_MODE, entry.secretKey, GCMParameterSpec(item.getInt("tlen"), iv))
          String(cipher.doFinal(Base64.decode(item.getString("ct"), Base64.DEFAULT)), Charsets.UTF_8)
        }
      }
    } catch (error: Exception) {
      Log.w("BloomStorage", "could not read a secret expo-secure-store kept", error)
      null
    }

  private fun keystoreKey(): SecretKey {
    val keystore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
    (keystore.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
    generator.init(
      KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build()
    )
    return generator.generateKey()
  }

  private companion object {
    const val KEYSTORE = "AndroidKeyStore"
    const val ALIAS = "so.oxy.bloom.storage"
    const val TRANSFORMATION = "AES/GCM/NoPadding"
    const val IV_BYTES = 12

    /** Set once Expo's secrets are copied; never a slot, which always has a `/`. */
    const val IMPORTED = "expo-secure-store-imported"
    const val EXPO_PREFERENCES = "SecureStore"

    /** expo-secure-store's default `keychainService`. */
    const val EXPO_SERVICE = "key_v1"
    const val EXPO_PREFIX = "$EXPO_SERVICE-bloom."

    fun stringList(text: String): List<String>? =
      try {
        val array = JSONArray(text)
        List(array.length()) { array.getString(it) }
      } catch (_: Exception) {
        null
      }

    /** `runtime.ts`'s `hex`: a string's UTF-8 bytes in lowercase hex. */
    fun hex(s: String): String = s.toByteArray(Charsets.UTF_8).joinToString("") { "%02x".format(it) }

    fun unhex(s: String): String? {
      if (s.length % 2 != 0) return null
      val bytes = ByteArray(s.length / 2)
      for (i in bytes.indices) {
        val high = Character.digit(s[2 * i], 16)
        val low = Character.digit(s[2 * i + 1], 16)
        if (high < 0 || low < 0) return null
        bytes[i] = ((high shl 4) or low).toByte()
      }
      return String(bytes, Charsets.UTF_8)
    }
  }
}

/** `file`: each store a directory of the app's files, each path one file (its name percent-encoded). */
internal class FileStore(context: Context) : Store {
  private val root = File(context.filesDir, "bloom")

  private fun dir(name: String) = File(root, encode(name))

  override fun get(name: String, key: String): String? {
    val file = File(dir(name), encode(key))
    return if (file.isFile) file.readText() else null
  }

  override fun set(name: String, key: String, value: String?) {
    val file = File(dir(name), encode(key))
    if (value == null) {
      file.delete()
      return
    }
    file.parentFile?.mkdirs()
    file.writeText(value)
  }

  override fun keys(name: String): List<String> = dir(name).list()?.map(::decode) ?: emptyList()
}

private fun encode(s: String): String = URLEncoder.encode(s, "UTF-8")

private fun decode(s: String): String = URLDecoder.decode(s, "UTF-8")
