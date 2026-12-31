// What `.keyframes(track, trigger)` and `.animation(timing, value)` play on Android, over Animation.bloom's `Animation`,
// `Keyframe` and `KeyframeTrack`, as the DOM plays them (`keyframes.ts`, `timing.ts`, `nodes.css`'s `.bl-animated`):
//
// - a track plays its property from `from` through each keyframe, each over its own duration and cubic-bezier, every time
//   the trigger changes to a truthy value; the view's own value holds after, and a track that is playing is the view's
//   opacity (it plays over it, as a Web Animation over the element's style), its translation, scale and turn are added
//   to the view's own (CSS's `translate`, `scale` and `rotate` beside its `transform`);
// - a timing transitions the view's opacity, and with a value only a change of that value opens it, for the timing's
//   length, its wait and 50 ms; a change of the value that resizes the view plays its size from the one it had (the one it
//   shows, mid-resize), over the same timing, its content laid out in the size it shows.
//
// None plays while the system's animations are off (Android's reduced motion, the web's `prefers-reduced-motion`).
// The emitter writes one `bloomMotion` per view, with the view's `.opacity`, where the last of them is written.
package so.oxy.bloom.std

import android.animation.ValueAnimator
import android.os.SystemClock
import android.view.Choreographer
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import so.oxy.bloom.ui.GridRef
import so.oxy.bloom.ui.gridRoot
import kotlin.coroutines.resume
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/** One refresh, posted on the UI looper even for work started by Task.run. */
internal suspend fun displayFrameMs(): Double = withContext(Dispatchers.Main.immediate) {
  suspendCancellableCoroutine { continuation ->
    val clock = Choreographer.getInstance()
    val callback = Choreographer.FrameCallback { nanos -> continuation.resume(nanos / 1_000_000.0) }
    clock.postFrameCallback(callback)
    continuation.invokeOnCancellation { clock.removeFrameCallback(callback) }
  }
}

/** A track and what plays it (`.keyframes(track, trigger)`). */
class BloomKeyframes(val track: KeyframeTrack, val trigger: Any?)

/** A `.animation(timing)` with no value: every change it covers plays. */
object BloomMotionAlways

private fun easing(curve: List<Double>): CubicBezierEasing =
  CubicBezierEasing(
    curve.getOrElse(0) { 0.0 }.toFloat(),
    curve.getOrElse(1) { 0.0 }.toFloat(),
    curve.getOrElse(2) { 1.0 }.toFloat(),
    curve.getOrElse(3) { 1.0 }.toFloat(),
  )

private fun <T> spec(animation: Animation) =
  tween<T>(
    durationMillis = max(0.0, animation.duration).roundToInt(),
    delayMillis = max(0.0, animation.wait).roundToInt(),
    easing = easing(animation.curve),
  )

/** What fires a track: the DOM's truthiness (`false`, `0`, `""` and none do not). */
private fun fires(trigger: Any?): Boolean =
  when (trigger) {
    null -> false
    is Boolean -> trigger
    is Number -> trigger.toDouble() != 0.0 && !trigger.toDouble().isNaN()
    is String -> trigger.isNotEmpty()
    else -> true
  }

private fun reduced(): Boolean = !ValueAnimator.areAnimatorsEnabled()

/** One track's play: its value while it plays, none otherwise. */
private fun BloomKeyframes.canPlay(): Boolean =
  fires(trigger) && track.keyframes.any { it.duration > 0.0 } && !reduced()

// A truthy trigger on insertion is already playing when the first layer is
// drawn. Waiting for the launched coroutine would flash the resting pose.
private class TrackPlay(initial: BloomKeyframes) {
  val value = Animatable(initial.track.from.toFloat())
  var playing by mutableStateOf(initial.canPlay())
  var job: Job? = null
}

/** A resize that plays: from one size to another, `progress` 0 to 1. */
private class Resize {
  /** The size last laid out, the one a change resizes from, and the resize playing. */
  var size: IntSize? = null
  var from: IntSize? = null
  var flight by mutableStateOf<Pair<IntSize, IntSize>?>(null)
  /** How far the resize playing has gone: a new one for each resize, at 0 from its first frame (one kept from the last resize stood at 1
   *  until the new one's coroutine reset it, so the view showed its new size for a frame, then jumped back and played). */
  var progress = Animatable(0f)
  var job: Job? = null
  /** The value the gate last saw, and until when it is open (uptime ms). */
  var key: Any? = Unset
  var openUntil = 0L
  /** The frame a resize starts on: its content is laid out in the size it changed to, shown in the one it had. */
  var clip = false

  /** The size the view shows: mid-resize, where the running resize has reached. */
  fun shown(): IntSize? {
    val (start, end) = flight ?: return size
    val t = progress.value
    return IntSize(
      start.width + ((end.width - start.width) * t).roundToInt(),
      start.height + ((end.height - start.height) * t).roundToInt(),
    )
  }

  object Unset
}

@Composable @androidx.compose.ui.UiComposable
fun Modifier.bloomMotion(
  opacity: Double? = null,
  offset: MotionOffset? = null,
  animation: Animation? = null,
  key: Any? = BloomMotionAlways,
  keyframes: List<BloomKeyframes> = emptyList(),
  turn3D: so.oxy.bloom.ui.Turn3D? = null,
  scale: Double? = null,
  corner: androidx.compose.ui.unit.Dp? = null,
  /** `.anchor(…)`: the point its scale and turn are about (its centre by default). */
  origin: so.oxy.bloom.ui.Anchor? = null,
): Modifier {
  val scope = rememberCoroutineScope()
  val resize = remember { Resize() }
  val timing by rememberUpdatedState(animation)
  // The gate: a change of the value opens it for the timing's length, its wait and 50 ms, and a resize after it plays.
  if (animation != null && key !== BloomMotionAlways) {
    SideEffect {
      if (resize.key !== Resize.Unset && resize.key != key) {
        val playing = resize.flight != null
        resize.from = resize.shown()
        if (playing) {
          resize.job?.cancel()
          resize.flight = null
        }
        resize.openUntil = SystemClock.uptimeMillis() + (animation.duration + animation.wait).roundToInt() + 50
      }
      resize.key = key
    }
  }
  fun open(): Boolean =
    timing != null && (key === BloomMotionAlways || SystemClock.uptimeMillis() <= resize.openUntil)
  // The view's own opacity, transitioned while the gate is open.
  val faded = remember { Animatable((opacity ?: 1.0).toFloat()) }
  LaunchedEffect(opacity) {
    val target = (opacity ?: 1.0).toFloat()
    val t = timing
    if (t != null && open() && !reduced()) faded.animateTo(target, spec(t)) else faded.snapTo(target)
  }
  // The view's own offset (`.offset({ x, y })` under the timing), drawn shifted as `bloomOffset` and transitioned as the opacity.
  val shiftX = remember { Animatable(so.oxy.bloom.ui.motionLength(offset?.x)) }
  val shiftY = remember { Animatable(so.oxy.bloom.ui.motionLength(offset?.y)) }
  val toX = so.oxy.bloom.ui.motionLength(offset?.x)
  val toY = so.oxy.bloom.ui.motionLength(offset?.y)
  LaunchedEffect(toX) {
    val t = timing
    if (t != null && open() && !reduced()) shiftX.animateTo(toX, spec(t)) else shiftX.snapTo(toX)
  }
  LaunchedEffect(toY) {
    val t = timing
    if (t != null && open() && !reduced()) shiftY.animateTo(toY, spec(t)) else shiftY.snapTo(toY)
  }
  // Each track: played from `from` through its keyframes each time its trigger fires, read as it is then.
  val plays = remember(keyframes.size) { keyframes.map { TrackPlay(it) } }
  keyframes.forEachIndexed { i, k ->
    val play = plays[i]
    LaunchedEffect(play, k.trigger) {
      if (!k.canPlay()) {
        if (play.job == null) play.playing = false
        return@LaunchedEffect
      }
      val now = k.track
      play.job?.cancel()
      play.job = scope.launch {
        try {
          play.value.snapTo(now.from.toFloat())
          play.playing = true
          for (frame in now.keyframes) {
            play.value.animateTo(
              frame.value.toFloat(),
              tween(durationMillis = max(0.0, frame.duration).roundToInt(), easing = easing(frame.curve)),
            )
          }
        } finally {
          play.playing = false
        }
      }
    }
  }
  // The view's own turn in depth (`.rotation3DEffect` under the timing): drawn in this layer, turned to a new angle as the
  // opacity fades.
  val turnX = remember { Animatable((turn3D?.x ?: 0.0).toFloat()) }
  val turnY = remember { Animatable((turn3D?.y ?: 0.0).toFloat()) }
  val turnZ = remember { Animatable((turn3D?.z ?: 0.0).toFloat()) }
  for ((turned, to) in listOf(turnX to turn3D?.x, turnY to turn3D?.y, turnZ to turn3D?.z)) {
    LaunchedEffect(to) {
      val target = (to ?: 0.0).toFloat()
      val t = timing
      if (t != null && open() && !reduced()) turned.animateTo(target, spec(t)) else turned.snapTo(target)
    }
  }
  // The view's own scale and corners (`.scale`, `.corner` under the timing): drawn in this layer, moved as the opacity fades.
  val grown = remember { Animatable((scale ?: 1.0).toFloat()) }
  LaunchedEffect(scale) {
    val target = (scale ?: 1.0).toFloat()
    val t = timing
    if (t != null && open() && !reduced()) grown.animateTo(target, spec(t)) else grown.snapTo(target)
  }
  val rounded = remember { Animatable(corner?.value ?: 0f) }
  LaunchedEffect(corner) {
    val target = corner?.value ?: 0f
    val t = timing
    if (t != null && open() && !reduced()) rounded.animateTo(target, spec(t)) else rounded.snapTo(target)
  }
  val sized =
    if (animation == null || key === BloomMotionAlways) this
    else {
      val grid = remember { GridRef() }
      this.gridRoot(grid).drawWithContent {
        if (resize.clip) clipRect { this@drawWithContent.drawContent() } else drawContent()
      }.layout { measurable, constraints ->
        resize.clip = false
        val flight = resize.flight
        if (flight != null) {
          // Mid-resize: laid out in the size it shows, as the DOM's element is in the width and height the resize sets.
          val shown = resize.shown()!!
          val (start, end) = flight
          val wide = start.width != end.width
          val tall = start.height != end.height
          val w = shown.width.coerceIn(constraints.minWidth, constraints.maxWidth)
          val h = shown.height.coerceIn(constraints.minHeight, constraints.maxHeight)
          val placeable = measurable.measure(
            Constraints(
              minWidth = if (wide) w else constraints.minWidth,
              maxWidth = if (wide) w else constraints.maxWidth,
              minHeight = if (tall) h else constraints.minHeight,
              maxHeight = if (tall) h else constraints.maxHeight,
            ),
          )
          return@layout layout(placeable.width, placeable.height) { placeable.place(0, 0) }
        }
        // A fixed frame already supplies its destination. On the first pass
        // measure its content at the visible size, just as on every later pass.
        // Content-sized views still need their normal measurement to find it.
        val target = if (resize.from != null) grid.fixedSize(this) else null
        val natural = if (target == null) measurable.measure(constraints) else null
        val next = target ?: IntSize(natural!!.width, natural.height)
        var shown = next
        if (resize.size != next) {
          val start = resize.from
          resize.from = null
          resize.size = next
          val t = timing
          if (start != null && t != null && t.duration > 0 && SystemClock.uptimeMillis() <= resize.openUntil && !reduced()) {
            val wide = abs(start.width - next.width) >= 1
            val tall = abs(start.height - next.height) >= 1
            if (wide || tall) {
              val from = IntSize(if (wide) start.width else next.width, if (tall) start.height else next.height)
              shown = from
              resize.clip = natural != null
              val progress = Animatable(0f)
              resize.progress = progress
              resize.flight = from to next
              resize.job = scope.launch {
                try {
                  progress.animateTo(1f, spec(t))
                } finally {
                  if (resize.flight?.second == next) resize.flight = null
                }
              }
            }
          }
        }
        val w = shown.width.coerceIn(constraints.minWidth, constraints.maxWidth)
        val h = shown.height.coerceIn(constraints.minHeight, constraints.maxHeight)
        val content = natural ?: measurable.measure(Constraints.fixed(w, h))
        layout(w, h) { content.place(0, 0) }
      }
    }
  return sized.graphicsLayer {
    var a = faded.value
    var x = shiftX.value
    var y = shiftY.value
    var s = 1f
    var r = 0f
    keyframes.forEachIndexed { i, k ->
      val play = plays.getOrNull(i) ?: return@forEachIndexed
      if (!play.playing) return@forEachIndexed
      val v = play.value.value
      when (k.track.property) {
        "opacity" -> a = v
        "x" -> x += v
        "y" -> y += v
        "scale" -> s *= v
        "rotation" -> r += v
      }
    }
    alpha = a.coerceIn(0f, 1f)
    translationX = x * density
    translationY = y * density
    scaleX = s * grown.value
    scaleY = s * grown.value
    rotationZ = r
    if (origin != null) transformOrigin = origin.origin
    if (corner != null) {
      shape = androidx.compose.foundation.shape.RoundedCornerShape(rounded.value.coerceAtLeast(0f).dp)
      clip = true
    }
    if (turn3D != null) so.oxy.bloom.ui.turnInDepth(this, turnX.value, turnY.value, rotationZ + turnZ.value, turn3D)
  }
}

/**
 * Bloom's named motions as timings (`.animation(.fade, value)`: the spec's `motion` table, MOTION in @oxy.so/bloom/motion), each
 * its duration over its easing's cubic-bezier. A spring (`select`, `expand`) plays as an ease-out of its response.
 */
object Motion {
  private val inOutQuad = listOf(0.455, 0.03, 0.515, 0.955)
  private val outExpo = listOf(0.16, 1.0, 0.3, 1.0)
  private val outQuart = listOf(0.165, 0.84, 0.44, 1.0)
  private val linear = listOf(0.0, 0.0, 1.0, 1.0)
  private val easeOut = listOf(0.0, 0.0, 0.58, 1.0)
  private val decelerate = listOf(0.0, 0.0, 0.2, 1.0)
  private val accelerate = listOf(0.4, 0.0, 1.0, 1.0)
  val press = Animation(100.0, inOutQuad, 0.0)
  val select = Animation(420.0, easeOut, 0.0)
  val expand = Animation(380.0, easeOut, 0.0)
  val present = Animation(220.0, inOutQuad, 0.0)
  val dismiss = Animation(150.0, inOutQuad, 0.0)
  val fade = Animation(160.0, inOutQuad, 0.0)
  val slide = Animation(200.0, listOf(0.25, 0.1, 0.25, 1.0), 0.0)
  val thumb = Animation(300.0, listOf(0.34, 1.2, 0.64, 1.0), 0.0)
  val pop = Animation(300.0, outExpo, 0.0)
  val roll = Animation(400.0, outExpo, 0.0)
  val enter = Animation(300.0, outQuart, 0.0)
  val exit = Animation(180.0, linear, 0.0)
  val restack = Animation(600.0, outQuart, 0.0)
  val spin = Animation(1000.0, linear, 0.0)
  val pulse = Animation(2000.0, listOf(0.4, 0.0, 0.6, 1.0), 0.0)
  val recede = Animation(1000.0, inOutQuad, 0.0)
  val reveal = Animation(400.0, decelerate, 0.0)
  val revealFade = Animation(240.0, decelerate, 0.0)
  val conceal = Animation(225.0, accelerate, 0.0)
  val concealFade = Animation(160.0, accelerate, 0.0)
}

/** `.offset({ x, y })` of a view under an `.animation` (`bloomMotion`'s): each a length as `.offset` takes it. */
class MotionOffset(val x: Any? = null, val y: Any? = null)
