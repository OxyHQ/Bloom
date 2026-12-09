// `stdlib/Bloom/Geolocation.bloom`'s externs for the kotlin-compose backend: one fix from `LocationManager`, with no Play services.
// The permission is asked by `Geolocation.bloom` (`Permissions.request(.location)`) before `locationCurrent`; a precise fix needs
// ACCESS_FINE_LOCATION, and a person who allowed only the approximate location is given the network's fix. A fix of the last
// minute is reused; otherwise Android 11+ asks `getCurrentLocation`, earlier versions one `requestSingleUpdate`, both bounded by
// the caller's timeout. The answer is the module's strings: `ok`, latitude, longitude, accuracy; or `denied`, `unavailable`,
// `timeout` alone.
package so.oxy.bloom.std

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Looper
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

/** How old a fix may be and still be given again. */
private const val MAXIMUM_AGE_MS = 60_000L

private fun allowed(name: String): Boolean =
  ContextCompat.checkSelfPermission(BloomPlatform.context, name) == PackageManager.PERMISSION_GRANTED

private fun answer(fix: Location): List<String> =
  listOf("ok", fix.latitude.toString(), fix.longitude.toString(), (if (fix.hasAccuracy()) fix.accuracy.toDouble() else 0.0).toString())

@SuppressLint("MissingPermission")
internal suspend fun locationCurrent(highAccuracy: Boolean, timeoutMs: Long): List<String> {
  val fine = allowed(Manifest.permission.ACCESS_FINE_LOCATION)
  val coarse = allowed(Manifest.permission.ACCESS_COARSE_LOCATION)
  if (!fine && !coarse) return listOf("denied")
  val manager = BloomPlatform.context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    ?: return listOf("unavailable")
  val enabled = runCatching { manager.getProviders(true) }.getOrDefault(emptyList())
  // The precise fix is GPS's when it may be read and is on; otherwise the network's (or the fused provider's, Android 12+).
  val order = buildList {
    if (highAccuracy && fine) add(LocationManager.GPS_PROVIDER)
    if (Build.VERSION.SDK_INT >= 31) add(LocationManager.FUSED_PROVIDER)
    add(LocationManager.NETWORK_PROVIDER)
    if (fine) add(LocationManager.GPS_PROVIDER)
    add(LocationManager.PASSIVE_PROVIDER)
  }.distinct().filter { it in enabled }
  if (order.isEmpty()) return listOf("unavailable")
  val now = System.currentTimeMillis()
  val recent = order
    .mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
    .filter { now - it.time <= MAXIMUM_AGE_MS && (!highAccuracy || !it.hasAccuracy() || it.accuracy <= 100f) }
    .minByOrNull { if (it.hasAccuracy()) it.accuracy else Float.MAX_VALUE }
  if (recent != null) return answer(recent)
  val provider = order.first { it != LocationManager.PASSIVE_PROVIDER || order.size == 1 }
  val fix = withTimeoutOrNull(if (timeoutMs > 0) timeoutMs else Long.MAX_VALUE) {
    withContext(Dispatchers.Main.immediate) { oneFix(manager, provider) }
  }
  return if (fix == null) listOf("timeout") else answer(fix)
}

@SuppressLint("MissingPermission")
private suspend fun oneFix(manager: LocationManager, provider: String): Location? =
  suspendCancellableCoroutine { continuation ->
    if (Build.VERSION.SDK_INT >= 30) {
      val signal = CancellationSignal()
      continuation.invokeOnCancellation { signal.cancel() }
      manager.getCurrentLocation(provider, signal, BloomPlatform.context.mainExecutor) { fix ->
        if (continuation.isActive) continuation.resume(fix)
      }
    } else {
      val listener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
          if (continuation.isActive) continuation.resume(location)
        }

        @Deprecated("Deprecated in Java")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}

        override fun onProviderDisabled(provider: String) {
          if (continuation.isActive) continuation.resume(null)
        }
      }
      continuation.invokeOnCancellation { manager.removeUpdates(listener) }
      @Suppress("DEPRECATION")
      manager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
    }
  }
