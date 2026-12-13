// `stdlib/Bloom/AppLifecycle.bloom`'s externs for the kotlin-compose backend: the app is in front while
// one of its activities is started ([AppForeground], which every app has: the runtime's media follows it too).
package so.oxy.bloom.std

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities

internal fun appIsForeground(): Boolean = AppForeground.front

internal fun observeAppForeground(onChange: (Boolean) -> Unit): () -> Unit = AppForeground.observe(onChange)

// `NetworkStatus`: the default network's transport and whether the system counts it as metered (`ConnectivityManager`, the
// ACCESS_NETWORK_STATE every Bloom app declares). A system that refuses (the permission removed, the callback quota spent) is no network
// known: `unknown` and unmetered.

private val connectivity: ConnectivityManager?
  get() = BloomPlatform.context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

private fun defaultCapabilities(): NetworkCapabilities? =
  try {
    connectivity?.let { manager -> manager.activeNetwork?.let(manager::getNetworkCapabilities) }
  } catch (_: RuntimeException) {
    null
  }

internal fun networkKindName(): String {
  val manager = connectivity ?: return "unknown"
  val caps =
    try {
      if (manager.activeNetwork == null) return "offline"
      defaultCapabilities()
    } catch (_: RuntimeException) {
      null
    } ?: return "unknown"
  return when {
    caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
    caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
    caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
    else -> "unknown"
  }
}

internal fun networkIsMetered(): Boolean {
  val caps = defaultCapabilities() ?: return false
  return caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
    !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
}

/** Whether there is a default network; a system that refuses to say counts as online (a connection then tries, and fails as it would). */
internal fun networkIsOnline(): Boolean {
  val manager = connectivity ?: return true
  return try {
    manager.activeNetwork != null
  } catch (_: RuntimeException) {
    true
  }
}

/** Calls [onChange] on the main thread at each change of the default network; the call it returns stops it. */
internal fun observeNetwork(onChange: () -> Unit): () -> Unit {
  val manager = connectivity ?: return {}
  val main = android.os.Handler(android.os.Looper.getMainLooper())
  val callback =
    object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) {
        main.post { onChange() }
      }

      override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
        main.post { onChange() }
      }

      override fun onLost(network: Network) {
        main.post { onChange() }
      }
    }
  return try {
    manager.registerDefaultNetworkCallback(callback)
    // A statement of its own: a lambda on the next line would be read as the call's trailing lambda.
    val stop: () -> Unit = {
      try {
        manager.unregisterNetworkCallback(callback)
      } catch (_: RuntimeException) {}
    }
    stop
  } catch (_: RuntimeException) {
    {}
  }
}
