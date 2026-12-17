// The data layer's view of the device's network on Android (Data.bloom's `QueryCache.configure(pausesOffline: true)`): the default
// network's changes reported to `DataEnvironment`, so a read waits while there is none. The JVM conformance harness stubs it
// (tests/jvm/DataStubs.kt): it has no Android.

package so.oxy.bloom.std

/** Reports the default network to the data layer (`DataEnvironment.setOnline`), once, from the first cache that pauses reads offline. */
private var networkFollowed = false

internal fun followNetwork() {
  if (networkFollowed) return
  networkFollowed = true
  val manager =
    BloomPlatform.context.getSystemService(android.content.Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager ?: return
  // A system that refuses to say counts as online: a read then tries, and fails as it would.
  fun report() {
    val online =
      try {
        manager.activeNetwork != null
      } catch (_: RuntimeException) {
        true
      }
    so.oxy.bloom.data.DataEnvironment.setOnline(online)
  }
  report()
  val main = android.os.Handler(android.os.Looper.getMainLooper())
  try {
    manager.registerDefaultNetworkCallback(
      object : android.net.ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: android.net.Network) {
          main.post { report() }
        }

        override fun onLost(network: android.net.Network) {
          main.post { report() }
        }
      },
    )
  } catch (_: RuntimeException) {}
}
