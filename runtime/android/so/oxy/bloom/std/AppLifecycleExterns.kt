// `stdlib/Bloom/AppLifecycle.bloom`'s externs for the kotlin-compose backend: the app is in front while
// one of its activities is started, counted by the application's activity callbacks (no lifecycle
// library). The count starts from the process's importance when the first observer arrives, since the
// activity that draws the app was started before it; callbacks run on the main thread.
package so.oxy.bloom.std

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Bundle
import java.util.concurrent.CopyOnWriteArrayList

private object AppForeground {
  private val observers = CopyOnWriteArrayList<(Boolean) -> Unit>()
  private var started = -1
  private var registered = false

  private fun importanceSaysFront(): Boolean {
    val info = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(info)
    return info.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
  }

  val front: Boolean
    @Synchronized get() = if (started < 0) importanceSaysFront() else started > 0

  @Synchronized
  fun observe(onChange: (Boolean) -> Unit): () -> Unit {
    if (!registered) {
      registered = true
      started = if (importanceSaysFront()) 1 else 0
      (BloomPlatform.context as? Application)?.registerActivityLifecycleCallbacks(callbacks)
    }
    observers.add(onChange)
    return { observers.remove(onChange) }
  }

  private fun move(by: Int) {
    val was: Boolean
    val now: Boolean
    synchronized(this) {
      was = started > 0
      started = (started + by).coerceAtLeast(0)
      now = started > 0
    }
    if (was != now) observers.forEach { it(now) }
  }

  private val callbacks =
    object : Application.ActivityLifecycleCallbacks {
      override fun onActivityStarted(activity: Activity) = move(1)

      override fun onActivityStopped(activity: Activity) = move(-1)

      override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}

      override fun onActivityResumed(activity: Activity) {}

      override fun onActivityPaused(activity: Activity) {}

      override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}

      override fun onActivityDestroyed(activity: Activity) {}
    }
}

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
