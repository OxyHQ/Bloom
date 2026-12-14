// `stdlib/Bloom/Storage.bloom`'s externs for the kotlin-compose backend: `KeyValueStore`,
// `SecureStore` and `FileStore` on the stores of Bloom's own storage module (`BloomStorage`'s
// `Stores.kt`, written beside this file). They are the same SQLite table, Keystore-held key and app
// files that a React Native build of the app keeps them in, so an app that moves from React Native
// to the native host under its own application ID keeps every value.
package so.oxy.bloom.std

import so.oxy.bloom.storage.FileStore
import so.oxy.bloom.storage.KeyValueStore
import so.oxy.bloom.storage.SecureStore
import so.oxy.bloom.storage.Store

private object BloomStores {
  val kv by lazy { KeyValueStore(BloomPlatform.context) }
  val secure by lazy { SecureStore(BloomPlatform.context) }
  val files by lazy { FileStore(BloomPlatform.context) }

  fun of(kind: String): Store =
    when (kind) {
      "kv" -> kv
      "secure" -> secure
      "file" -> files
      else -> throw IllegalArgumentException("BloomStorage: no store kind `$kind` (kv, secure, file)")
    }
}

/** A native build holds every kind: there is no JavaScript backend to install one. */
internal fun storageIsNative(kind: String): Boolean = true

/**
 * `SessionStore`: the app's process is its session (the web's is the tab), so its values live in memory and end with the
 * process, never written to the device.
 */
private object SessionValues {
  private val stores = java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.ConcurrentHashMap<String, String>>()

  private fun of(name: String) = stores.getOrPut(name) { java.util.concurrent.ConcurrentHashMap() }

  fun get(name: String, key: String): String? = of(name)[key]

  fun set(name: String, key: String, value: String?) {
    if (value == null) of(name).remove(key) else of(name)[key] = value
  }

  fun keys(name: String): List<String> = of(name).keys.sorted()
}

internal fun nativeGet(kind: String, name: String, key: String): String? =
  if (kind == "session") SessionValues.get(name, key) else BloomStores.of(kind).get(name, key)

internal fun nativeSet(kind: String, name: String, key: String, value: String?) {
  if (kind == "session") SessionValues.set(name, key, value) else BloomStores.of(kind).set(name, key, value)
}

internal fun nativeKeys(kind: String, name: String): List<String> =
  if (kind == "session") SessionValues.keys(name) else BloomStores.of(kind).keys(name)

// The JavaScript backends' externs (`./stores`): unreachable here (`storageIsNative` holds), and the
// same stores if a caller reaches them.
internal fun storageGet(kind: String, name: String, key: String): String? = nativeGet(kind, name, key)

internal fun storageSet(kind: String, name: String, key: String, value: String?) = nativeSet(kind, name, key, value)

internal fun storageKeys(kind: String, name: String): List<String> = nativeKeys(kind, name)

// `KeyValueStore.onExternalChange`: one process writes the stores here, so no other tab ever changes a key under the app.
internal fun storageObserve(kind: String, name: String, key: String, action: (String?) -> Unit): () -> Unit = {}
