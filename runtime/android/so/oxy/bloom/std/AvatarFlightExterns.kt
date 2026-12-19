// `AvatarFlight.bloom` on Android: the old kit's `useAvatarFlights` and `AvatarFlightLayer` (`src/avatar-flight`, the React kit) in
// Compose, as the DOM's `avatar-flight.ts` does. An anchor records its drawing in a graphics layer and keeps where it is in the window;
// `launch` takes each source's drawing as a picture at that moment (the picture it left as), so the source may leave right after. The
// layer has no room of its own and draws the pictures in the air where they are in the window (the last child of the screen's
// `ZStack`, over the screen); it takes no touch. Each flight waits where
// it left until its target is composed (60 frames at most), then flies on the old kit's curve: an arc bowing above the straight line, a
// merge fading over its last stretch. An anchor a flight leaves or lands on keeps its room and is not drawn while it is in the air.
// With animations off (the system's animator scale at 0) nothing flies.
package so.oxy.bloom.std

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** One flight as `AvatarFlightSpec.fields` writes it. */
internal data class AvatarFlightSpecFields(
  val key: String,
  val from: String,
  val to: String,
  val arc: Boolean,
  val easeOut: Boolean,
  val duration: Int,
  val delay: Int,
  val merge: Boolean,
  /** In points. */
  val landingSize: Float?,
)

/** The nine strings of each flight, read back. */
internal fun avatarFlightSpecs(fields: List<String>): List<AvatarFlightSpecFields> =
  fields.chunked(9).filter { it.size == 9 }.map {
    AvatarFlightSpecFields(
      key = it[0],
      from = it[1],
      to = it[2],
      arc = it[3] != "straight",
      easeOut = it[4] == "out",
      duration = it[5].toIntOrNull() ?: 0,
      delay = it[6].toIntOrNull() ?: 0,
      merge = it[7] == "1",
      landingSize = it[8].toFloatOrNull(),
    )
  }

/** The box at [progress] (0…1) of a flight; [arc] bows it above the straight line (the old kit's `avatarFlightPoint`). */
internal fun avatarFlightPoint(from: Rect, to: Rect, progress: Float, arc: Boolean): Rect {
  val t = if (arc) progress * progress * (3 - 2 * progress) else progress
  val distance = hypot(to.left - from.left, to.top - from.top)
  val cx = from.left + (to.left - from.left) * 0.3f
  val cy = min(from.top, to.top) - min(110f, distance * 0.22f)
  val x = if (arc) (1 - t) * (1 - t) * from.left + 2 * (1 - t) * t * cx + t * t * to.left else from.left + (to.left - from.left) * t
  val y = if (arc) (1 - t) * (1 - t) * from.top + 2 * (1 - t) * t * cy + t * t * to.top else from.top + (to.top - from.top) * t
  val w = from.width + (to.width - from.width) * t
  val h = from.height + (to.height - from.height) * t
  return Rect(Offset(x, y), Size(w, h))
}

/** A merging flight's opacity at [progress]: whole until the last stretch, then fading out. */
internal fun avatarMergeOpacity(progress: Float): Float {
  val t = progress * progress * (3 - 2 * progress)
  return if (t >= MERGE_FADE_FROM) max(0f, (1 - t) / (1 - MERGE_FADE_FROM)) else 1f
}

private const val MERGE_FADE_FROM = 0.78f
private const val SETTLE_FRAMES = 60
private val EASE_OUT = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

internal class AvatarFlight(val spec: AvatarFlightSpecFields, val from: Rect, val picture: ImageBitmap) {
  var to by mutableStateOf<Rect?>(null)
  var arrived by mutableStateOf(false)
  val progress = Animatable(0f)
}

/** What one `AvatarFlights` keeps: its anchors' drawings and boxes (px, in the window) and the flights in the air. */
internal class AvatarFlightRig {
  val layers = HashMap<String, GraphicsLayer>()
  val boxes = HashMap<String, Rect>()
  val flights = mutableStateListOf<AvatarFlight>()
  var generation = 0
  var reduced = false
  var density = 1f

  fun isFlying(key: String): Boolean = flights.any { !it.arrived && (it.spec.from == key || it.spec.to == key) }

  fun arrive(flight: AvatarFlight, generation: Int) {
    if (generation != this.generation) return
    flight.arrived = true
    if (flights.all { it.arrived }) flights.clear()
  }
}

private fun animationsOff(context: android.content.Context): Boolean =
  android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f

internal fun avatarFlightsSession(): Any = AvatarFlightRig()

@Composable @androidx.compose.ui.UiComposable
@PublishedApi
internal fun avatarAnchorSurface(session: Any?, key: String, content: @Composable () -> Unit) {
  val rig = session as AvatarFlightRig
  val layer = rememberGraphicsLayer()
  val context = LocalContext.current
  rig.reduced = animationsOff(context)
  DisposableEffect(rig, key, layer) {
    rig.layers[key] = layer
    onDispose {
      if (rig.layers[key] === layer) {
        rig.layers.remove(key)
        rig.boxes.remove(key)
      }
    }
  }
  Box(
    Modifier
      .onGloballyPositioned {
        if (rig.layers[key] === layer) rig.boxes[key] = Rect(it.positionInWindow(), Size(it.size.width.toFloat(), it.size.height.toFloat()))
      }
      .drawWithContent {
        layer.record { this@drawWithContent.drawContent() }
        // A flight leaving it or landing on it draws the avatar: here its room is kept.
        if (!rig.isFlying(key)) drawLayer(layer)
      },
  ) { content() }
}

/** Flies [flight] once its target is composed; gives it up after [SETTLE_FRAMES] frames without one. */
private suspend fun fly(rig: AvatarFlightRig, flight: AvatarFlight, generation: Int) {
  repeat(SETTLE_FRAMES) {
    val target = rig.boxes[flight.spec.to]?.takeIf { it.width > 0f && it.height > 0f && rig.layers.containsKey(flight.spec.to) }
    if (target != null) {
      val size = flight.spec.landingSize?.let { it * rig.density }
      flight.to = if (size == null) target else Rect(Offset(target.center.x - size / 2f, target.center.y - size / 2f), Size(size, size))
      flight.progress.animateTo(
        1f,
        tween(durationMillis = flight.spec.duration, delayMillis = flight.spec.delay, easing = if (flight.spec.easeOut) EASE_OUT else LinearEasing),
      )
      rig.arrive(flight, generation)
      return
    }
    withFrameNanos {}
  }
  rig.arrive(flight, generation)
}

@Composable @androidx.compose.ui.UiComposable
@PublishedApi
internal fun avatarFlightSurface(session: Any?) {
  val rig = session as AvatarFlightRig
  rig.density = LocalDensity.current.density
  rig.reduced = animationsOff(LocalContext.current)
  var origin by remember { mutableStateOf(Offset.Zero) }
  val generation = rig.generation
  for (flight in rig.flights) key(flight) { LaunchedEffect(flight) { fly(rig, flight, generation) } }
  // No room of its own: it draws the flights where they are in the window, from wherever it is (the last child of the screen's
  // `ZStack`, so it draws over the screen).
  Box(
    Modifier
      .layout { measurable, _ ->
        val placeable = measurable.measure(Constraints.fixed(0, 0))
        layout(0, 0) { placeable.place(0, 0) }
      }
      .onGloballyPositioned { origin = it.positionInWindow() }
      .drawWithContent {
        drawContent()
        for (flight in rig.flights) {
          if (flight.arrived) continue
          val to = flight.to
          val p = flight.progress.value
          val box = if (to == null) flight.from else avatarFlightPoint(flight.from, to, p, flight.spec.arc)
          drawImage(
            flight.picture,
            dstOffset = IntOffset((box.left - origin.x).roundToInt(), (box.top - origin.y).roundToInt()),
            dstSize = IntSize(box.width.roundToInt().coerceAtLeast(1), box.height.roundToInt().coerceAtLeast(1)),
            alpha = if (flight.spec.merge && to != null) avatarMergeOpacity(p) else 1f,
          )
        }
      },
  )
}

internal suspend fun avatarFlightsLaunch(session: Any?, specs: List<String>): Boolean = withContext(Dispatchers.Main) {
  val rig = session as AvatarFlightRig
  val generation = ++rig.generation
  rig.flights.clear()
  val parsed = avatarFlightSpecs(specs)
  if (rig.reduced || parsed.isEmpty()) return@withContext false
  val flights = parsed.mapNotNull { spec ->
    val from = rig.boxes[spec.from]?.takeIf { it.width > 0f && it.height > 0f } ?: return@mapNotNull null
    val layer = rig.layers[spec.from] ?: return@mapNotNull null
    val picture = runCatching { layer.toImageBitmap() }.getOrNull() ?: return@mapNotNull null
    AvatarFlight(spec, from, picture)
  }
  if (generation != rig.generation || flights.isEmpty()) return@withContext false
  rig.flights.addAll(flights)
  true
}

internal fun avatarFlightsCancel(session: Any?) {
  val rig = session as AvatarFlightRig
  rig.generation++
  rig.flights.clear()
}
