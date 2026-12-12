// Owned by the generated Activity. Embedded Bloom surfaces inherit the host application's notice.
package so.oxy.bloom.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.flowWithLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** Read the default route, including VPNs. A captive portal is not validated internet access.
 * Initial registration and its snapshot run off the UI thread. Network callbacks are ordered by
 * Android; the lock lets the initial snapshot finish before any of those callbacks publish. */
internal fun defaultInternet(manager: ConnectivityManager): Flow<Boolean> = callbackFlow {
  val lock = Any()
  var current: Network? = null
  fun publish(capabilities: NetworkCapabilities) {
    trySend(capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
      capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))
  }
  val callback = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) {
      synchronized(lock) { current = network }
    }
    override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
      synchronized(lock) { if (network == current) publish(caps) }
    }
    override fun onLost(network: Network) {
      synchronized(lock) {
        if (current == network) {
          current = null
          trySend(false)
        }
      }
    }
  }
  var registered = false
  try {
    synchronized(lock) {
      manager.registerDefaultNetworkCallback(callback)
      registered = true
      current = manager.activeNetwork
      val network = current
      if (network == null) trySend(false)
      else manager.getNetworkCapabilities(network)?.let(::publish)
    }
    awaitClose()
  } catch (error: RuntimeException) {
    // Apps can remove the normal permission or exhaust Android's callback quota. Unknown
    // connectivity must leave an otherwise working application available.
    if (error is kotlinx.coroutines.CancellationException) throw error
    android.util.Log.w("BloomConnection", "Unable to observe the default network", error)
  } finally {
    if (registered) manager.unregisterNetworkCallback(callback)
    close()
  }
}.flowOn(Dispatchers.IO)

private enum class Notice { Offline, Restored }

@Composable @androidx.compose.ui.UiComposable
fun ConnectionFrame(messagesResource: Int, content: @Composable () -> Unit) {
  val context = LocalContext.current
  val lifecycle = LocalLifecycleOwner.current.lifecycle
  val manager = remember(context) { context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager }
  val readings = remember(manager, lifecycle) {
    defaultInternet(manager).flowWithLifecycle(lifecycle, Lifecycle.State.STARTED)
  }
  val notice by produceState<Notice?>(null, readings) {
    readings.distinctUntilChanged().collectLatest { online ->
      if (!online) {
        value = Notice.Offline
      } else if (value != null) {
        value = Notice.Restored
        delay(2500)
        value = null
      }
    }
  }
  // Loading translations is deferred until the first outage; navigation never waits for a file.
  var catalog by remember(messagesResource) { mutableStateOf<JSONObject?>(null) }
  val needsCatalog = notice != null && catalog == null
  LaunchedEffect(needsCatalog, messagesResource) {
    if (needsCatalog) {
      catalog = withContext(Dispatchers.IO) {
        context.resources.openRawResource(messagesResource).bufferedReader().use { JSONObject(it.readText()) }
      }
    }
  }
  val message = notice?.let { phase ->
    catalog?.let {
      val tag = Environment.localeIdentifier.replace('_', '-')
      val language = java.util.Locale.forLanguageTag(tag).toLanguageTag().substringBefore('-')
      val messages = it.optJSONObject(language) ?: it.getJSONObject("en")
      messages.getString(if (phase == Notice.Offline) "offline" else "restored")
    }
  }
  ConnectionFrameLayout(message, content)
}

@Composable @androidx.compose.ui.UiComposable
internal fun ConnectionFrameLayout(message: String?, content: @Composable () -> Unit) {
  val safe = WindowInsets.safeDrawing
  val consumed = if (message == null) WindowInsets(0, 0, 0, 0) else safe.only(WindowInsetsSides.Top)
  Column(Modifier.fillMaxSize()) {
    if (message != null) {
      Box(
        Modifier.fillMaxWidth().background(Colors.surface)
          .windowInsetsPadding(safe.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
          .padding(vertical = 4.dp),
        contentAlignment = Alignment.Center,
      ) {
        Text(message, font = Font.caption1Medium, foreground = Colors.foreground,
          textAlign = TextAlignment.center, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
      }
    }
    CompositionLocalProvider(LocalAppConsumedInsets provides consumed) {
      Box(Modifier.weight(1f).fillMaxWidth().consumeWindowInsets(consumed)) { content() }
    }
  }
}
