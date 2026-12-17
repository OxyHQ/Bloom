// `AmbientField()`: the colour field behind the welcome and the chat of Gemies (its `AmbientField.tsx`): three
// soft blobs of colour, a violet, an olive and an orange, entering from below and drifting, over a warm glow at the
// foot of the frame. At rest it drifts only while awake (it appeared, or the person touched it, in the last
// [AwakeMillis]; the DOM's `data-awake`), then keeps its place and draws no frame; a voice state other than idle keeps
// it drifting, as the visualiser it is then.
//
// It is drawn, not composed: one canvas, three radial gradients and an ellipse, with the animation read in the draw
// phase only. Nothing recomposes per frame and nothing is blurred: a radial gradient that falls to nothing inside its
// circle is the soft edge the web gets from a 70 px blur of the whole field, and the blur is what an Android frame
// could not afford (it would blur the page every frame). The blobs blend with the page behind them (`multiply`
// in the light scheme, `screen` in the dark one), as the web's `mix-blend-mode` does, which is what keeps three
// overlapping hues from reading as grey.
//
// The voice (`input`, `output`: `AudioStream.inputLevel`, `outputLevel`, 0 to 1) is the louder of the two, eased as Gemies' meter is
// (60 ms up, 200 ms down): it swells each blob by its reach and beats it on a 900 ms pulse, brightens it, and keeps the field drifting
// while there is one (Gemies' `AmbientField.tsx` and `useAmbientWave`). Read in the draw phase only: a meter's readings redraw, never
// recompose. At silence the swell is none and nothing moves.
package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.semantics.clearAndSetSemantics
import kotlinx.coroutines.delay

/** `AmbientField({ layout: … })`: a screen's field, or a short card's, whose blobs keep a phone screen's size and spread wider. */
enum class AmbientLayout { screen, sheet }

/** `AmbientField({ state: … })`: the hue of each blob. `thinking` and `speaking` are the voice visualiser's. */
enum class AmbientState(val first: Long, val second: Long, val third: Long) {
  idle(0xFF8B5AE0, 0xFFB8C24A, 0xFFF26A21),
  listening(0xFF8B5AE0, 0xFFB8C24A, 0xFFF26A21),
  thinking(0xFF92400E, 0xFFEAB308, 0xFFFBBF24),
  speaking(0xFF1E2870, 0xFF6366F1, 0xFF9333EA),
}

/** One keyframe stop of a float loop: translation in vw and vh, and scale. */
private class Stop(val x: Float, val y: Float, val scale: Float)

/** A blob: its diameter in vmax, where it enters from and rests (vw, vh), its delay, its float loop's period and stops. */
private class Blob(
  val w: Float, val sx: Float, val sy: Float, val rx: Float, val ry: Float,
  val delayMillis: Int, val periodMillis: Int, val a: Stop, val b: Stop,
)

private val Blobs = listOf(
  Blob(51f, -52f, 70f, -22f, 50f, 850, 8000, Stop(4f, 2f, 1.08f), Stop(2f, -3f, 0.96f)),
  Blob(47f, 52f, 72f, 20f, 48f, 1030, 11000, Stop(-4f, 3f, 0.94f), Stop(-2f, -2f, 1.06f)),
  Blob(49f, 12f, 80f, -2f, 57f, 1190, 9500, Stop(-3f, -3f, 1.06f), Stop(2f, 2f, 0.95f)),
)

/** How often the drift is redrawn: its loops last 8 to 11 s, so 30 a second is as smooth as 60 to the eye at half the cost. */
private const val DriftFps = 30
/** How long the drift runs once the field wakes (it appears, or the person touches it): the DOM's `AMBIENT_AWAKE_MS`. */
private const val AwakeMillis = 4400L
private const val EnterMillis = 2400
private val EnterEase = CubicBezierEasing(0.22f, 0.7f, 0.24f, 1f)
private const val BlobOpacityLight = 0.55f
private const val BlobOpacityDark = 0.4f
private val RestColor = Color(0xFFC7A377)
private const val RestOpacityLight = 0.122f
private const val RestOpacityDark = 0.078f
private const val SheetReference = 800f
private const val SheetSpread = 1.4f
private const val SheetShift = 0.17f
/** How strongly each blob answers the voice (the original's `amp`). */
private val Reach = floatArrayOf(1f, 1.2f, 0.9f)
/** The meter's ease: up in 60 ms, down in 200 (Gemies' `LEVEL_ATTACK_MS`, `LEVEL_RELEASE_MS`). */
private const val AttackMillis = 60
private const val ReleaseMillis = 200
/** The beat a voice adds over the slow drift: 900 ms each way, eased as a sine. */
private const val PulseMillis = 900
private val PulseEase = CubicBezierEasing(0.37f, 0f, 0.63f, 1f)
/** Below this voice level the field is at silence. */
private const val LiveLevel = 0.01f

/** The voice level the field answers: the louder of what is heard and what is said, 0 to 1. */
internal fun ambientLevel(input: Double, output: Double): Float = maxOf(input, output).toFloat().coerceIn(0f, 1f)

/** How much a voice at [level] swells a blob of [reach] at [pulse] (0 to 1 of its beat): 1 at silence. */
internal fun ambientSwell(reach: Float, level: Float, pulse: Float): Float = 1f + level * (0.3f * reach + 0.3f * (pulse - 0.5f))

/** A blob's opacity at [level]: its resting one brightened by half again at full voice, at most 1. */
internal fun ambientBrightness(resting: Float, level: Float): Float = minOf(1f, resting * (1f + level * 0.5f))
private fun smooth(t: Float) = t * t * (3f - 2f * t)

private val Origin = Stop(0f, 0f, 1f)

/** The float loop's pose at [phase] (0 to 1) into [out] (x, y, scale): origin, a, b, origin, each segment eased in and out as CSS does. Allocates nothing: it runs every frame. */
private fun Blob.pose(phase: Float, out: FloatArray) {
  val from: Stop
  val to: Stop
  val local: Float
  when {
    phase >= 2f / 3f -> { from = b; to = Origin; local = (phase - 2f / 3f) * 3f }
    phase >= 1f / 3f -> { from = a; to = b; local = (phase - 1f / 3f) * 3f }
    else -> { from = Origin; to = a; local = phase * 3f }
  }
  val e = smooth(local)
  out[0] = from.x + (to.x - from.x) * e
  out[1] = from.y + (to.y - from.y) * e
  out[2] = from.scale + (to.scale - from.scale) * e
}

/**
 * The field, filling its parent and taking no touch. [entrance] plays the staggered 2.4 s entry (the intro's);
 * without it the blobs are at rest. The drift runs for a while after it appears and after a touch, then rests;
 * [paused] stops it (a route pushed over it keeps it composed), as does a screen out of front and the app stopping. [intensity] is the field's opacity. With the system's animations
 * off (`animator_duration_scale` 0) the field is still: at rest, entered, not drifting.
 */
@Composable @androidx.compose.ui.UiComposable
fun AmbientField(
  entrance: Boolean = false,
  paused: Boolean = false,
  intensity: Double = 1.0,
  layout: AmbientLayout = AmbientLayout.screen,
  state: AmbientState = AmbientState.idle,
  input: Double = 0.0,
  output: Double = 0.0,
  modifier: Modifier = Modifier,
) {
  val dark = LocalDark.current
  val still = androidx.compose.ui.platform.LocalContext.current.let {
    android.provider.Settings.Global.getFloat(it.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
  }
  // Only the screen in front drifts: a tab kept behind another, or a screen under a pushed one, keeps its place.
  val drifting = !paused && !still && LocalRouteInFront.current
  // Each wake (the first composition is its appearance, then a touch) drifts it for [AwakeMillis] from where it is; a
  // voice state other than idle drifts it for as long as it lasts.
  var wakes by remember { androidx.compose.runtime.mutableIntStateOf(1) }
  // The voice, eased, and its beat while there is one.
  val voice = ambientLevel(input, output)
  val live = voice > LiveLevel && !still
  val level = remember { Animatable(0f) }
  LaunchedEffect(voice) {
    level.animateTo(voice, tween(if (voice > level.value) AttackMillis else ReleaseMillis, easing = LinearEasing))
  }
  val pulse = remember { Animatable(0.5f) }
  if (live && !paused) {
    LaunchedEffect(Unit) {
      while (true) {
        pulse.animateTo(1f, tween(PulseMillis, easing = PulseEase))
        pulse.animateTo(0f, tween(PulseMillis, easing = PulseEase))
      }
    }
  }
  val endless = state != AmbientState.idle || live
  // Each blob's entrance (0 to 1) and fade, started once; each blob's drift phase, one loop.
  val enter = remember { Blobs.map { Animatable(if (entrance && !still) 0f else 1f) } }
  val fade = remember { Blobs.map { Animatable(if (entrance && !still) 0f else 1f) } }
  if (entrance && !still) {
    Blobs.forEachIndexed { i, blob ->
      LaunchedEffect(i) {
        delay(blob.delayMillis.toLong())
        enter[i].animateTo(1f, tween(EnterMillis, easing = EnterEase))
      }
      LaunchedEffect(i, "fade") {
        delay(blob.delayMillis.toLong())
        fade[i].animateTo(1f, tween((EnterMillis * 0.6f).toInt(), easing = EnterEase))
      }
    }
  }
  // The drift is slow (8 to 11 s a lap) and soft: it is redrawn at DriftFps, not at the display's rate, from one
  // clock that every blob reads in the draw phase. A paused, still or resting field has no clock and draws nothing
  // more; a wake goes on from where it rested.
  val clock = remember { androidx.compose.runtime.mutableLongStateOf(0L) }
  if (drifting) {
    LaunchedEffect(wakes, endless) {
      val from = clock.longValue
      val begun = System.nanoTime()
      while (true) {
        val passed = (System.nanoTime() - begun) / 1_000_000L
        clock.longValue = from + passed
        if (!endless && passed >= AwakeMillis) break
        delay(1000L / DriftFps)
      }
    }
  }
  val pose = remember { FloatArray(3) }
  val colors = remember(state) { listOf(Color(state.first), Color(state.second), Color(state.third)) }
  val blobOpacity = if (dark) BlobOpacityDark else BlobOpacityLight
  val blend = if (dark) BlendMode.Screen else BlendMode.Multiply
  // A touch on the field (where nothing over it takes the touch) wakes it; it watches the pointer and consumes nothing.
  val waker = Modifier.pointerInput(Unit) {
    awaitPointerEventScope {
      while (true) {
        val event = awaitPointerEvent(PointerEventPass.Initial)
        if (event.type == PointerEventType.Press || event.type == PointerEventType.Enter) wakes++
      }
    }
  }
  Canvas(modifier.fillMaxSize().clearAndSetSemantics {}.then(waker)) {
    val w = size.width
    val h = size.height
    val sheet = layout == AmbientLayout.sheet
    val vw = w / 100f * (if (sheet) SheetSpread else 1f)
    val vh = h / 100f
    val vmax = maxOf(w, h, if (sheet) SheetReference * density else 0f) / 100f
    val centerX = w / 2f + if (sheet) w * SheetShift else 0f
    val centerY = h / 2f
    val k = intensity.toFloat()
    val amp = level.value
    val beat = pulse.value
    // The warm floor glow: an ellipse centred low in the frame.
    run {
      val rx = 0.57f * w
      val ry = 0.37f * h
      scale(1f, ry / rx, pivot = Offset(0.5f * w, 0.92f * h)) {
        drawCircle(
          Brush.radialGradient(
            0f to RestColor.copy(alpha = (if (dark) RestOpacityDark else RestOpacityLight) * k),
            0.7f to Color.Transparent,
            center = Offset(0.5f * w, 0.92f * h), radius = rx,
          ),
          radius = rx * 1.2f, center = Offset(0.5f * w, 0.92f * h),
        )
      }
    }
    Blobs.forEachIndexed { i, blob ->
      val t = enter[i].value
      blob.pose((clock.longValue % blob.periodMillis).toFloat() / blob.periodMillis, pose)
      val fx = pose[0]
      val fy = pose[1]
      val fs = pose[2]
      val size = blob.w * vmax
      val cx = centerX + (blob.sx + (blob.rx - blob.sx) * t) * vw + fx * vw
      val cy = centerY + (blob.sy + (blob.ry - blob.sy) * t) * vh + fy * vh
      val scale = (0.55f + 0.45f * t) * fs * ambientSwell(Reach[i], amp, beat)
      val radius = size / 2f * scale
      val color = colors[i]
      // The gradient's origin sits off the circle's centre (35%, 35% of its box) and falls to nothing at 64% of it.
      // The web blurs the field by 70 px, which melts the circle's rim into the page; here the gradient itself is
      // drawn to its end, with the eased fall a blur would leave, so there is no rim to melt.
      val origin = Offset(cx - radius + 0.35f * 2f * radius, cy - radius + 0.35f * 2f * radius)
      val reach = 0.64f * 2f * radius
      val a0 = ambientBrightness(blobOpacity * fade[i].value, amp) * k
      drawCircle(
        Brush.radialGradient(
          0f to color.copy(alpha = a0),
          0.35f to color.copy(alpha = a0 * 0.62f),
          0.7f to color.copy(alpha = a0 * 0.16f),
          1f to color.copy(alpha = 0f),
          center = origin, radius = reach,
        ),
        radius = reach, center = origin, blendMode = blend,
      )
    }
  }
}
