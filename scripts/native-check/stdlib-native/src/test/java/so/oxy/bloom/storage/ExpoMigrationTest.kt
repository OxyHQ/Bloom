package so.oxy.bloom.storage

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.security.keystore.KeyGenParameterSpec
import android.util.Base64
import java.io.File
import java.security.Key
import java.security.KeyStore
import java.security.KeyStoreSpi
import java.security.Provider
import java.security.SecureRandom
import java.security.Security
import java.security.cert.Certificate
import java.security.spec.AlgorithmParameterSpec
import java.util.Collections
import java.util.Date
import java.util.Enumeration
import javax.crypto.Cipher
import javax.crypto.KeyGeneratorSpi
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * An app built with `--with-expo` and then without it keeps what it stored: its `@Model`
 * records and `KeyValueStore` (expo-sqlite's files in `files/SQLite/`) and its
 * `SecureStore` secrets (expo-secure-store's `SecureStore` preferences). Each Expo file
 * here is written in the layout those modules write (expo-sqlite 58, expo-secure-store 58),
 * under the keys `runtime.ts`'s `secureStorage` uses.
 */
@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [34])
class ExpoMigrationTest {
  private lateinit var context: Context

  @Before
  fun setUp() {
    context = RuntimeEnvironment.getApplication()
    FakeAndroidKeyStore.install()
  }

  @After
  fun tearDown() = FakeAndroidKeyStore.uninstall()

  /** A database expo-sqlite left, as a killed app leaves it: rows still in the write-ahead log. */
  private fun expoDatabase(name: String, schema: String, vararg rows: String) {
    val scratch = File(context.cacheDir, "scratch-$name")
    val db =
      SQLiteDatabase.openDatabase(
        scratch.path,
        null,
        SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.CREATE_IF_NECESSARY or SQLiteDatabase.ENABLE_WRITE_AHEAD_LOGGING,
      )
    db.rawQuery("PRAGMA wal_autocheckpoint=0", null).use { it.moveToFirst() }
    db.execSQL(schema)
    for (row in rows) db.execSQL(row)
    val wal = File(scratch.path + "-wal")
    assertTrue("the rows are in the write-ahead log", wal.length() > 0)
    val dir = File(context.filesDir, "SQLite").apply { mkdirs() }
    scratch.copyTo(File(dir, name))
    wal.copyTo(File(dir, "$name-wal"))
    db.close()
  }

  @Test
  fun theRecordsExpoSqliteKeptAreReadAfterTheMove() {
    expoDatabase(
      "bloom-data.db",
      "CREATE TABLE bloom_records (type TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (type, id))",
      "INSERT INTO bloom_records VALUES ('Note', '1', '{\"title\":\"kept\"}', 1)",
      "INSERT INTO bloom_records VALUES ('Note', '2', '{\"title\":\"also kept\"}', 2)",
    )
    val databases = Databases(context)
    val db = databases.open("bloom-data.db")
    assertEquals(
      "2;2:id4:jsons1:1s16:{\"title\":\"kept\"}s1:2s21:{\"title\":\"also kept\"}",
      databases.all(db, "SELECT id, json FROM bloom_records ORDER BY id", "[]"),
    )
    databases.closeAll()
    assertTrue(context.getDatabasePath("bloom-data.db").isFile)
    assertFalse(File(context.filesDir, "SQLite/bloom-data.db").exists())
    assertFalse(File(context.filesDir, "SQLite/bloom-data.db-wal").exists())
  }

  @Test
  fun aDatabaseBloomAlreadyHasIsNotReplaced() {
    val databases = Databases(context)
    val db = databases.open("bloom-data.db")
    databases.exec(db, "CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('bloom')")
    databases.closeAll()
    expoDatabase("bloom-data.db", "CREATE TABLE t (v TEXT)", "INSERT INTO t VALUES ('expo')")
    val again = Databases(context)
    assertEquals("1;1:vs5:bloom", again.all(again.open("bloom-data.db"), "SELECT v FROM t", "[]"))
    again.closeAll()
  }

  @Test
  fun theKeyValueStoreExpoSqliteKeptIsRead() {
    expoDatabase(
      "bloom-kv.db",
      "CREATE TABLE IF NOT EXISTS bloom_kv (name TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (name, key))",
      "INSERT INTO bloom_kv VALUES ('settings', 'theme', 'dark')",
    )
    val kv = KeyValueStore(context)
    assertEquals("dark", kv.get("settings", "theme"))
    assertEquals(listOf("theme"), kv.keys("settings"))
    kv.close()
  }

  // ---- expo-secure-store ----

  private fun hex(s: String) = s.toByteArray(Charsets.UTF_8).joinToString("") { "%02x".format(it) }

  /** What expo-secure-store 58's `setItemImpl` stores for `value` (AES, no authentication). */
  private fun expoItem(value: String): String {
    val alias = "AES/GCM/NoPadding:key_v1:keystoreUnauthenticated"
    val keystore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val key =
      (keystore.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.secretKey
        ?: javax.crypto.KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
          init(KeyGenParameterSpec.Builder(alias, 3).setKeySize(256).build())
          generateKey()
        }
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key)
    val spec = cipher.parameters.getParameterSpec(GCMParameterSpec::class.java)
    return JSONObject()
      .put("ct", Base64.encodeToString(cipher.doFinal(value.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP))
      .put("iv", Base64.encodeToString(spec.iv, Base64.NO_WRAP))
      .put("tlen", spec.tLen)
      .put("scheme", "aes")
      .put("usesKeystoreSuffix", true)
      .put("keystoreAlias", "key_v1")
      .put("requireAuthentication", false)
      .toString()
  }

  /** `secureStorage`'s writes through expo-secure-store: the store's list, then each secret. */
  private fun expoSecrets(name: String, listed: List<String>, secrets: Map<String, String>) {
    val prefs = context.getSharedPreferences("SecureStore", Context.MODE_PRIVATE).edit()
    prefs.putString("key_v1-bloom.${hex(name)}", expoItem(JSONArray(listed).toString()))
    for ((key, value) in secrets) prefs.putString("key_v1-bloom.${hex(name)}.${hex(key)}", expoItem(value))
    prefs.commit()
  }

  @Test
  fun theSecretsExpoSecureStoreKeptAreReadOnce() {
    expoSecrets(
      "session",
      listOf("token", "refresh é"),
      // `removed` was taken off the list; its asynchronous delete never ran.
      mapOf("token" to "secret-1", "refresh é" to "secret-2", "removed" to "gone"),
    )
    val store = SecureStore(context)
    assertEquals("secret-1", store.get("session", "token"))
    assertEquals("secret-2", store.get("session", "refresh é"))
    assertNull(store.get("session", "removed"))
    assertEquals(listOf("refresh é", "token"), store.keys("session"))

    // Copied entries leave Expo's file; one never listed stays, and is never read.
    val expo = context.getSharedPreferences("SecureStore", Context.MODE_PRIVATE).all.keys
    assertEquals(setOf("key_v1-bloom.${hex("session")}.${hex("removed")}"), expo)

    // A secret removed here stays removed, in this run and the next.
    store.set("session", "token", null)
    assertNull(SecureStore(context).get("session", "token"))
    assertEquals("secret-2", SecureStore(context).get("session", "refresh é"))
  }

  @Test
  fun aSecretABloomBuildRemovedStaysRemoved() {
    // A Bloom build without the import signed in, then out; Expo's older token is still there.
    SecureStore(context).set("session", "token", "newer")
    SecureStore(context).set("session", "token", null)
    context.getSharedPreferences("bloom.secure", Context.MODE_PRIVATE).edit().remove("expo-secure-store-imported").commit()
    expoSecrets("session", listOf("token"), mapOf("token" to "older"))
    assertNull(SecureStore(context).get("session", "token"))
  }

  @Test
  fun aSecretTheKeystoreCouldNotReadIsReadOnTheNextLaunch() {
    expoSecrets("session", listOf("token", "other"), mapOf("token" to "secret-1", "other" to "secret-2"))
    // The keystore fails once, on the first secret it is asked for.
    FakeAndroidKeyStore.failures = 1
    val first = SecureStore(context)
    val read = listOf(first.get("session", "token"), first.get("session", "other"))
    assertTrue("the first launch could not read everything", read.contains(null))
    // The next launch reads what the first could not; nothing copied is lost.
    val next = SecureStore(context)
    assertEquals("secret-1", next.get("session", "token"))
    assertEquals("secret-2", next.get("session", "other"))
    assertEquals(emptySet<String>(), context.getSharedPreferences("SecureStore", Context.MODE_PRIVATE).all.keys)
  }

  // ---- expo-file-system ----

  @Test
  fun theFilesExpoFileSystemKeptAreReadUnderTheirNames() {
    // `fileStorage` percent-encodes the names into a URI; expo-file-system decodes them back.
    val expo = File(context.filesDir, "bloom/my notes/a b é.txt")
    expo.parentFile!!.mkdirs()
    expo.writeText("from expo")
    File(context.filesDir, "bloom/plain/c.txt").apply { parentFile!!.mkdirs() }.writeText("plain")
    val files = FileStore(context)
    assertEquals("from expo", files.get("my notes", "a b é.txt"))
    assertEquals(listOf("a b é.txt"), files.keys("my notes"))
    assertEquals("plain", files.get("plain", "c.txt"))
    files.set("my notes", "a b é.txt", "from bloom")
    assertEquals("from bloom", FileStore(context).get("my notes", "a b é.txt"))
    assertFalse(expo.exists())
    assertEquals(listOf("a b é.txt"), FileStore(context).keys("my notes"))
    files.set("my notes", "a b é.txt", null)
    assertNull(FileStore(context).get("my notes", "a b é.txt"))
  }

  @Test
  fun aSecretBloomAlreadyHoldsIsKept() {
    val before =
      context.getSharedPreferences("bloom.secure", Context.MODE_PRIVATE)
    SecureStore(context).set("session", "token", "newer")
    // A Bloom build without the import ran first: no mark, and Expo's copy is older.
    before.edit().remove("expo-secure-store-imported").commit()
    expoSecrets("session", listOf("token"), mapOf("token" to "older"))
    assertEquals("newer", SecureStore(context).get("session", "token"))
  }
}

/**
 * The parts of the Android Keystore the stores use (a `KeyStore` of secret keys, AES key
 * generation from a `KeyGenParameterSpec`), in memory: Robolectric has no keystore.
 */
private object FakeAndroidKeyStore {
  val keys = HashMap<String, SecretKey>()

  /** How many reads of an Expo key fail (as a busy keystore's do) before they work again. */
  var failures = 0

  class Spi : KeyStoreSpi() {
    override fun engineGetKey(alias: String, password: CharArray?): Key? = keys[alias]

    override fun engineGetEntry(alias: String, protParam: KeyStore.ProtectionParameter?): KeyStore.Entry? {
      if (alias.contains("key_v1") && failures > 0) {
        failures--
        throw java.security.ProviderException("keystore busy")
      }
      return keys[alias]?.let { KeyStore.SecretKeyEntry(it) }
    }

    override fun engineGetCertificateChain(alias: String): Array<Certificate>? = null

    override fun engineGetCertificate(alias: String): Certificate? = null

    override fun engineGetCreationDate(alias: String): Date? = null

    override fun engineSetKeyEntry(alias: String, key: Key, password: CharArray?, chain: Array<Certificate>?) {
      keys[alias] = key as SecretKey
    }

    override fun engineSetKeyEntry(alias: String, key: ByteArray, chain: Array<Certificate>?) =
      throw UnsupportedOperationException()

    override fun engineSetCertificateEntry(alias: String, cert: Certificate) = throw UnsupportedOperationException()

    override fun engineDeleteEntry(alias: String) {
      keys.remove(alias)
    }

    override fun engineAliases(): Enumeration<String> = Collections.enumeration(keys.keys.toList())

    override fun engineContainsAlias(alias: String) = alias in keys

    override fun engineSize() = keys.size

    override fun engineIsKeyEntry(alias: String) = alias in keys

    override fun engineIsCertificateEntry(alias: String) = false

    override fun engineGetCertificateAlias(cert: Certificate): String? = null

    override fun engineStore(stream: java.io.OutputStream?, password: CharArray?) = Unit

    override fun engineLoad(stream: java.io.InputStream?, password: CharArray?) = Unit
  }

  class Generator : KeyGeneratorSpi() {
    private var alias = ""

    override fun engineInit(random: SecureRandom?) = throw UnsupportedOperationException()

    override fun engineInit(params: AlgorithmParameterSpec, random: SecureRandom?) {
      alias = (params as KeyGenParameterSpec).keystoreAlias
    }

    override fun engineInit(keysize: Int, random: SecureRandom?) = throw UnsupportedOperationException()

    override fun engineGenerateKey(): SecretKey =
      SecretKeySpec(ByteArray(32).also { SecureRandom().nextBytes(it) }, "AES").also { keys[alias] = it }
  }

  private class P : Provider("AndroidKeyStore", 1.0, "in-memory keystore for tests") {
    init {
      put("KeyStore.AndroidKeyStore", Spi::class.java.name)
      put("KeyGenerator.AES", Generator::class.java.name)
    }
  }

  fun install() {
    keys.clear()
    failures = 0
    Security.removeProvider("AndroidKeyStore")
    Security.addProvider(P())
  }

  fun uninstall() {
    Security.removeProvider("AndroidKeyStore")
    keys.clear()
  }
}
