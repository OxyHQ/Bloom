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

internal fun nativeGet(kind: String, name: String, key: String): String? = BloomStores.of(kind).get(name, key)

internal fun nativeSet(kind: String, name: String, key: String, value: String?) {
  BloomStores.of(kind).set(name, key, value)
}

internal fun nativeKeys(kind: String, name: String): List<String> = BloomStores.of(kind).keys(name)

// The JavaScript backends' externs (`./stores`): unreachable here (`storageIsNative` holds), and the
// same stores if a caller reaches them.
internal fun storageGet(kind: String, name: String, key: String): String? = nativeGet(kind, name, key)

internal fun storageSet(kind: String, name: String, key: String, value: String?) = nativeSet(kind, name, key, value)

internal fun storageKeys(kind: String, name: String): List<String> = nativeKeys(kind, name)
