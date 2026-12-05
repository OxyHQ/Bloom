// Bloom's native storage module: its three stores.
package so.oxy.bloom.storage

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.database.sqlite.SQLiteStatement
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.io.File
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.KeyStore
import javax.crypto.BadPaddingException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONArray
import org.json.JSONException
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
   * counts only while its store's list names it.
   *
   * - **Only into a store Bloom never used.** When a Bloom build that ran before this import
   *   existed has written here (its keystore key exists), nothing is copied: a secret it
   *   wrote or removed since is newer than Expo's, and a removed one would come back.
   * - **Each copied entry leaves Expo's file**, so a secret removed here never comes back.
   * - **A failure that may pass** (the keystore busy or erroring) leaves what it could not
   *   read in Expo's file and the import open, so the next launch reads it again. One that
   *   cannot pass (its key gone with a reinstall, a sealed item that no longer opens) is
   *   dropped, as expo-secure-store drops it.
   */
  private fun importExpo() {
    if (prefs.contains(IMPORTED)) return
    val expo = context.getSharedPreferences(EXPO_PREFERENCES, Context.MODE_PRIVATE)
    val entries = expo.all
    val resuming = prefs.contains(IMPORTING)
    if (!resuming && (prefs.all.isNotEmpty() || keystoreHas(ALIAS))) {
      prefs.edit().putBoolean(IMPORTED, true).commit()
      return
    }
    val copied = ArrayList<String>()
    var retry = false
    val edit = prefs.edit()
    for ((entry, sealed) in entries) {
      if (!entry.startsWith(EXPO_PREFIX) || sealed !is String) continue
      val hexName = entry.removePrefix(EXPO_PREFIX)
      if ('.' in hexName) continue
      val name = unhex(hexName) ?: continue
      val list =
        when (val opened = expoOpen(sealed)) {
          is Opened.Text -> stringList(opened.text) ?: emptyList()
          Opened.Gone -> emptyList()
          Opened.Later -> {
            retry = true
            continue
          }
        }
      var complete = true
      for (key in list) {
        val secretEntry = "$entry.${hex(key)}"
        val stored = entries[secretEntry] as? String ?: continue
        when (val opened = expoOpen(stored)) {
          is Opened.Text -> {
            // A secret copied on an earlier, unfinished pass (and maybe changed since) stays.
            if (!prefs.contains(slot(name, key))) edit.putString(slot(name, key), seal(opened.text))
            copied += secretEntry
          }
          Opened.Gone -> copied += secretEntry
          Opened.Later -> complete = false
        }
      }
      // The list stays while one of its secrets is to be read again.
      if (complete) copied += entry else retry = true
    }
    edit.putBoolean(if (retry) IMPORTING else IMPORTED, true)
    if (!retry) edit.remove(IMPORTING)
    if (!edit.commit()) return
    if (copied.isNotEmpty()) expo.edit().apply { copied.forEach(::remove) }.commit()
  }

  /** What reading an expo-secure-store item gave. */
  private sealed interface Opened {
    class Text(val text: String) : Opened

    /** It can never be read here: no such key, another scheme, or a seal that does not open. */
    object Gone : Opened

    /** It could not be read now (the keystore failed); it may be later. */
    object Later : Opened
  }

  private fun expoOpen(stored: String): Opened {
    val item =
      try {
        JSONObject(stored)
      } catch (_: JSONException) {
        return Opened.Gone
      }
    if (item.optString("scheme") != "aes" || item.optBoolean("requireAuthentication")) return Opened.Gone
    val service = item.optString("keystoreAlias").ifEmpty { EXPO_SERVICE }
    val alias =
      if (item.optBoolean("usesKeystoreSuffix")) "$TRANSFORMATION:$service:keystoreUnauthenticated"
      else "$TRANSFORMATION:$service"
    return try {
      val keystore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
      val entry = keystore.getEntry(alias, null) as? KeyStore.SecretKeyEntry ?: return Opened.Gone
      val cipher = Cipher.getInstance(TRANSFORMATION)
      val iv = Base64.decode(item.getString("iv"), Base64.DEFAULT)
      cipher.init(Cipher.DECRYPT_MODE, entry.secretKey, GCMParameterSpec(item.getInt("tlen"), iv))
      Opened.Text(String(cipher.doFinal(Base64.decode(item.getString("ct"), Base64.DEFAULT)), Charsets.UTF_8))
    } catch (error: Exception) {
      val permanent =
        error is BadPaddingException ||
          error is JSONException ||
          error is IllegalArgumentException ||
          error is KeyPermanentlyInvalidatedException
      Log.w("BloomStorage", "could not read a secret expo-secure-store kept", error)
      if (permanent) Opened.Gone else Opened.Later
    }
  }

  private fun keystoreHas(alias: String): Boolean =
    try {
      KeyStore.getInstance(KEYSTORE).apply { load(null) }.containsAlias(alias)
    } catch (_: Exception) {
      false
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

    /** Set while some of Expo's secrets are still to be read again. */
    const val IMPORTING = "expo-secure-store-importing"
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

/**
 * `file`: each store a directory of the app's files, each path one file (its name percent-encoded).
 *
 * A `--with-expo` build kept the same files in the same directory, but under their names as
 * written (`runtime.ts`'s `fileStorage` percent-encodes them into a URI, which
 * expo-file-system decodes back), so a name with a space, an accent or a `/` sits elsewhere:
 * it is read from there until it is next written or deleted.
 */
internal class FileStore(context: Context) : Store {
  private val root = File(context.filesDir, "bloom")

  private fun dir(name: String) = File(root, encode(name))

  /** Where a `--with-expo` build kept `key` of `name`, when that is inside the stores' directory. */
  private fun expoFile(name: String, key: String): File? =
    File(File(root, name), key).takeIf { it.canonicalPath.startsWith(root.canonicalPath + File.separator) }

  override fun get(name: String, key: String): String? {
    val file = File(dir(name), encode(key))
    if (file.isFile) return file.readText()
    return expoFile(name, key)?.takeIf { it.isFile }?.readText()
  }

  override fun set(name: String, key: String, value: String?) {
    val file = File(dir(name), encode(key))
    expoFile(name, key)?.takeIf { it.canonicalPath != file.canonicalPath && it.isFile }?.delete()
    if (value == null) {
      file.delete()
      return
    }
    file.parentFile?.mkdirs()
    file.writeText(value)
  }

  override fun keys(name: String): List<String> {
    val out = LinkedHashSet<String>()
    // An entry is a key's encoding, or (from a `--with-expo` build) the key as written.
    dir(name).list()?.forEach { entry ->
      val key = decodeOrNull(entry)
      out += if (key != null && encode(key) == entry) key else entry
    }
    val expo = File(root, name)
    if (expo.canonicalPath != dir(name).canonicalPath) expo.listFiles()?.filter { it.isFile }?.forEach { out += it.name }
    return out.toList()
  }
}

private fun encode(s: String): String = URLEncoder.encode(s, "UTF-8")

private fun decode(s: String): String = URLDecoder.decode(s, "UTF-8")

private fun decodeOrNull(s: String): String? =
  try {
    decode(s)
  } catch (_: IllegalArgumentException) {
    null
  }
