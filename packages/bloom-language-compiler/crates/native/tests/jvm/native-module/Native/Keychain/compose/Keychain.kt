// The app's side of `extern native "Keychain"` (Native/Keychain/Keychain.bloom) for the JVM test:
// the object the generated `KeychainSpec` holds it to, in the module's package.
package bloom.nativejvm.keychain

object Keychain : KeychainSpec {
  private val store = LinkedHashMap<String, String>()

  override fun read(key: String): String? {
    // A platform failure (a `NullPointerException` here) crosses as a Bloom error.
    if (key == "boom") throw NullPointerException("no keychain")
    return store[key]
  }

  private val listeners = ArrayList<(KeyChange) -> Unit>()

  override fun write(key: String, value: String) {
    store[key] = value
    for (l in listeners.toList()) l(KeyChange(key))
  }

  override fun onChange(listener: (KeyChange) -> Unit): () -> Unit {
    listeners.add(listener)
    return { listeners.remove(listener) }
  }

  override fun keys(): List<String> = store.keys.toList()

  override suspend fun token(scope: String): String {
    kotlinx.coroutines.yield()
    if (scope != "feed") throw java.io.IOException("no scope $scope")
    return "token:$scope"
  }
}
