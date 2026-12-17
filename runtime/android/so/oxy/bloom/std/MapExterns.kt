// `stdlib/Bloom/Map.bloom`'s externs for the kotlin-compose backend: `MapView` on MapLibre Native (`org.maplibre.gl:android-sdk`,
// a dependency of an app that uses this module only), its `MapView` in a Compose `AndroidView` (a `TextureView`, so the frame's
// corners clip it), following the activity's lifecycle while it is drawn.
//
// The box fills its frame from the first frame, in the muted fill while the style loads (MapLibre's own loading colour is set to
// it). The map is north up and flat (no rotation, no tilt), with no logo, credit or compass of its own (the caller draws its credit
// in the view's overlay). It opens on what the program said (`mapOpen`: its style and first camera), or on a camera asked for
// before the map was ready.
//
// The camera is reported as MapLibre moves it: throttled while it moves, settled when it is idle, and once when the style has
// loaded. Who moved it is MapLibre's own reason for the move: a gesture is the person's; this file's moves (animations, `move`) and
// the map's are the app's.
//
// Each marker is a composable over the map (`mapAnchor`), placed in the layout's placement phase on its coordinate's point, centred
// on it: a camera move places the markers again without composing them again. Their order is the program's (the active one last,
// drawn above the others).
package so.oxy.bloom.std

import android.os.SystemClock
import android.view.View
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlin.math.roundToInt
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdate
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapLibreMapOptions
import org.maplibre.android.maps.MapView
import so.oxy.bloom.ui.Colors

/** How often the camera is reported while it moves, in milliseconds. */
private const val MOVE_REPORT_MS = 100L

/** How long the app's camera takes to get somewhere, animated, in milliseconds. */
private const val MOVE_MS = 500

/** What the runtime keeps of one map. */
internal class MapRig {
  @Volatile var map: MapLibreMap? = null
  /** The style's URL, once the program said it. */
  @Volatile var style: String? = null
  /** The style the map draws now. */
  @Volatile var drawnStyle: String? = null
  /** The camera it opens on (`cameraParts`), once the program said it. */
  @Volatile var opening: List<Double>? = null
  /** A camera asked for before the map was ready: where it opens instead. */
  @Volatile var pending: List<Double>? = null
  /** Bumped on every camera move: the anchors read it where they are placed. */
  val frame = mutableIntStateOf(0)
  /** Builds or restyles the map once what it needs is there (the surface's). */
  @Volatile var ready: (() -> Unit)? = null

  /** The point of `latitude`, `longitude` on the map's view, in pixels; none before the map is ready. */
  fun project(latitude: Double, longitude: Double): android.graphics.PointF? =
    map?.projection?.toScreenLocation(LatLng(latitude, longitude))
}

internal fun mapSession(): Any = MapRig()

/** The camera: latitude, longitude, zoom, west, south, east, north. */
private fun reading(map: MapLibreMap): List<Double> {
  val camera = map.cameraPosition
  val box = map.projection.visibleRegion.latLngBounds
  val target = camera.target ?: LatLng(0.0, 0.0)
  return listOf(
    target.latitude,
    target.longitude,
    camera.zoom,
    box.longitudeWest,
    box.latitudeSouth,
    box.longitudeEast,
    box.latitudeNorth,
  )
}

/** `parts` (Map.bloom's `cameraParts`) as MapLibre's camera update; none when it cannot be read. */
private fun cameraUpdate(map: MapLibreMap, parts: List<Double>): CameraUpdate? = when {
  parts.size >= 4 && parts[0] == 0.0 ->
    if (parts[3] >= 0) CameraUpdateFactory.newLatLngZoom(LatLng(parts[1], parts[2]), parts[3])
    else CameraUpdateFactory.newLatLng(LatLng(parts[1], parts[2]))
  parts.size >= 7 && parts[0] == 1.0 -> {
    val box = LatLngBounds.from(parts[4], parts[3], parts[2], parts[1])
    val padding = (parts[5] * android.content.res.Resources.getSystem().displayMetrics.density).roundToInt()
    val fitted = map.getCameraForLatLngBounds(box, intArrayOf(padding, padding, padding, padding))
    when {
      fitted == null -> null
      parts[6] >= 0 && fitted.zoom > parts[6] ->
        CameraUpdateFactory.newCameraPosition(CameraPosition.Builder(fitted).zoom(parts[6]).build())
      else -> CameraUpdateFactory.newCameraPosition(fitted)
    }
  }
  parts.size >= 2 && parts[0] == 2.0 -> CameraUpdateFactory.zoomBy(parts[1])
  else -> null
}

/** Moves `map` to `parts`, animated or at once. */
private fun applyCamera(map: MapLibreMap, parts: List<Double>, animated: Boolean) {
  val update = cameraUpdate(map, parts) ?: return
  if (animated) map.animateCamera(update, MOVE_MS) else map.moveCamera(update)
}

@Composable @androidx.compose.ui.UiComposable
internal fun mapSurface(
  session: Any?,
  onCamera: (List<Double>, Boolean, Boolean) -> Unit,
  onPress: (Double, Double) -> Unit,
  layer: @Composable () -> Unit,
) {
  val rig = session as MapRig
  val context = LocalContext.current
  val owner = LocalLifecycleOwner.current
  val reportCamera by rememberUpdatedState(onCamera)
  val reportPress by rememberUpdatedState(onPress)
  val loading = Colors.mutedFill.toArgb()
  val view = remember {
    MapLibre.getInstance(context)
    MapView(
      context,
      MapLibreMapOptions.createFromAttributes(context)
        .textureMode(true)
        .foregroundLoadColor(loading)
        .attributionEnabled(false)
        .logoEnabled(false)
        .compassEnabled(false)
        .rotateGesturesEnabled(false)
        .tiltGesturesEnabled(false),
    ).also { it.onCreate(null) }
  }
  DisposableEffect(owner, view) {
    var gone = false
    var byPerson = false
    var moving = false
    var lastMove = 0L
    var reported = false
    val bump = { rig.frame.intValue += 1 }
    val layout = View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> bump() }
    view.addOnLayoutChangeListener(layout)
    val build = build@{
      val map = rig.map ?: return@build
      val style = rig.style ?: return@build
      if (style == rig.drawnStyle) return@build
      rig.drawnStyle = style
      map.setStyle(style) {
        bump()
        // The camera it opened at, settled and the app's, once; a move under way reports its own end.
        if (!reported && !moving && !gone) {
          reported = true
          reportCamera(reading(map), false, true)
        }
      }
    }
    view.getMapAsync { map ->
      if (gone) return@getMapAsync
      val opening = rig.pending ?: rig.opening
      rig.pending = null
      if (opening != null) {
        view.post {
          if (!gone) cameraUpdate(map, opening)?.let { map.moveCamera(it) }
          bump()
        }
      }
      map.addOnCameraMoveStartedListener { reason ->
        moving = true
        byPerson = reason == MapLibreMap.OnCameraMoveStartedListener.REASON_API_GESTURE
      }
      map.addOnCameraMoveListener {
        bump()
        val now = SystemClock.uptimeMillis()
        if (now - lastMove >= MOVE_REPORT_MS) {
          lastMove = now
          reportCamera(reading(map), byPerson, false)
        }
      }
      map.addOnCameraIdleListener {
        bump()
        moving = false
        lastMove = 0L
        if (reported) reportCamera(reading(map), byPerson, true)
        byPerson = false
      }
      map.addOnMapClickListener { point ->
        reportPress(point.latitude, point.longitude)
        false
      }
      rig.map = map
      build()
    }
    rig.ready = build
    val lifecycle = LifecycleEventObserver { _, event ->
      when (event) {
        Lifecycle.Event.ON_START -> view.onStart()
        Lifecycle.Event.ON_RESUME -> view.onResume()
        Lifecycle.Event.ON_PAUSE -> view.onPause()
        Lifecycle.Event.ON_STOP -> view.onStop()
        else -> {}
      }
    }
    owner.lifecycle.addObserver(lifecycle)
    onDispose {
      gone = true
      owner.lifecycle.removeObserver(lifecycle)
      view.removeOnLayoutChangeListener(layout)
      rig.map?.let { map ->
        // A surface drawn again for the same session opens where this one was.
        val at = reading(map)
        rig.opening = listOf(0.0, at[0], at[1], at[2])
      }
      rig.map = null
      rig.drawnStyle = null
      if (rig.ready === build) rig.ready = null
      view.onStop()
      view.onDestroy()
    }
  }
  Box(Modifier.fillMaxSize().clipToBounds().background(Colors.mutedFill)) {
    AndroidView(factory = { view }, modifier = Modifier.matchParentSize())
    Box(Modifier.matchParentSize()) { layer() }
  }
}

/** What the map opens on: the style's URL and the first camera (empty: the whole world). */
internal fun mapOpen(session: Any?, style: String, camera: List<Double>) {
  val rig = session as? MapRig ?: return
  rig.style = style
  if (camera.isNotEmpty()) rig.opening = camera
  rig.ready?.invoke()
}

/** Draws the map with another style, where it is. */
internal fun mapStyle(session: Any?, style: String) {
  val rig = session as? MapRig ?: return
  rig.style = style
  rig.ready?.invoke()
}

/** Moves the camera; before the map is ready, it is where the map opens. */
internal fun mapCamera(session: Any?, camera: List<Double>, animated: Boolean) {
  val rig = session as? MapRig ?: return
  if (camera.isEmpty()) return
  val map = rig.map
  if (map == null) {
    // A zoom by a step needs a camera to step from: before the map, there is none to keep.
    if (camera[0] != 2.0) rig.pending = camera
    return
  }
  applyCamera(map, camera, animated)
}

/** `content`, centred on the point at `latitude`, `longitude` of the session's map, placed again as the camera moves. */
@Composable @androidx.compose.ui.UiComposable
internal fun mapAnchor(session: Any?, latitude: Double, longitude: Double, content: @Composable () -> Unit) {
  val rig = session as MapRig
  var size by remember { mutableStateOf(IntSize.Zero) }
  Box(
    Modifier
      .offset {
        // Read where it is placed: a camera move places the anchor again, without composing it.
        rig.frame.intValue
        val at = rig.project(latitude, longitude) ?: return@offset IntOffset(-100_000, -100_000)
        IntOffset(at.x.roundToInt() - size.width / 2, at.y.roundToInt() - size.height / 2)
      }
      .onSizeChanged { size = it },
  ) {
    content()
  }
}
