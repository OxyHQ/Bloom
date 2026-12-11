// `.aliaLight()`: Alia's light, the spectrum that travels round the edge of a pill. One broad band of colour (violet,
// rose, amber, green, teal, blue) orbits the view's outline in 4.4 s, easing from 0.68 to 1.32 times its mean speed,
// and diffuses through the face of the view and out into the air around it (a rim lit from within and from outside,
// brightest at the edge itself). It is what the "Ask Alia" button of Gemies draws, and what its conversation sheet
// grows out of.
//
// The table below is the one of Gemies' `alia-spectrum-geometry.ts`, and the DOM's `alia-light.ts` holds the same
// numbers (`alia_light_tables_match`, a cargo test, reads both): the light is the same colours and the same profile
// on every backend.
//
// It is drawn, not composed. One AGSL shader (the rim's signed-distance field, which handles any corner radius) is
// handed two child shaders, a sweep gradient of the spectrum and a linear gradient of the falloff, and each frame
// changes only five uniforms: nothing is rebuilt, recomposed or blurred, and the clock is read in the draw phase.
// AGSL needs Android 13 (API 33): below it the light is not drawn and the view is as it was without it.
//
// With the system's animations off (`ValueAnimator.areAnimatorsEnabled()` is false: "Remove animations", battery
// saver) the light rests at the frame the web rests at, and no frame is requested for it.
package so.oxy.bloom.ui

import android.animation.ValueAnimator
import android.graphics.Canvas
import android.graphics.Color as AndroidColor
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.graphics.SweepGradient
import android.os.Build
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/** One travelling wavelength: where it sits round the outline (a signed fraction of the perimeter), its two colours, its strength. */
private class Wavelength(val offset: Float, val dark: Long, val light: Long, val opacity: Float)

private val SpectrumLight = listOf(
  Wavelength(-0.3f, 0xA38AC8, 0x8872A7, 0f),
  Wavelength(-0.22f, 0xA38AC8, 0x8872A7, 0.32f),
  Wavelength(-0.157f, 0xD77D99, 0xBD5E7F, 0.65f),
  Wavelength(-0.1f, 0xE4AC50, 0xBC872B, 0.89f),
  Wavelength(-0.048f, 0x70C490, 0x378E63, 1f),
  Wavelength(0f, 0x45C0CB, 0x1398A8, 1f),
  Wavelength(0.073f, 0x569FEC, 0x367EC6, 0.94f),
  Wavelength(0.167f, 0x829BE1, 0x687FBC, 0.5f),
  Wavelength(0.26f, 0x829BE1, 0x687FBC, 0f),
)

/** The signed distance to the rim, in control heights (negative inside), and how much light is there. The same light diffuses through the face and into the air. */
private val SpectrumFalloff = listOf(
  -0.5f to 0f,
  -0.36f to 0.012f,
  -0.25f to 0.055f,
  -0.18f to 0.105f,
  -0.1f to 0.21f,
  -0.055f to 0.32f,
  -0.028f to 0.44f,
  -0.012f to 0.61f,
  0f to 0.94f,
  0.018f to 0.81f,
  0.055f to 0.63f,
  0.11f to 0.46f,
  0.19f to 0.29f,
  0.29f to 0.15f,
  0.41f to 0.057f,
  0.57f to 0f,
)

/** One lap of the light, in milliseconds. */
private const val OrbitMillis = 4400L

/** The frame the light rests at (the web's `SPECTRUM_REST_FRAME`, in 50 ms frames), when it does not move. */
private const val RestMillis = 82L * 50L

/** The falloff is measured in the height of a control, never more than this: a card taller than a button keeps a button's halo. */
private val UnitCap = 44.dp

/**
 * How often the light is redrawn. It moves about 4 px a frame at this rate along a soft edge: as smooth to the eye as
 * 60 a second, at half the cost of the shader (measured on an emulator: `scripts/alia-light-device.mjs`).
 */
private const val Fps = 30

/** How long the light moves once it wakes (it appears, or the person touches or hovers it): one lap, the DOM's `GLASS_AWAKE_MS`. */
private const val AwakeMillis = OrbitMillis

/** The reach of the light past the edge, in units: the last distance of the falloff, with the room for its anti-aliasing. */
private const val Reach = 0.58f

// Positions are in the canvas's coordinates. The spectrum is looked up by the direction from the centre, normalised
// by each half axis before it is turned, so a wide pill stretches the sweep as the web's conic gradient is stretched.
private const val RimShader = """
    uniform shader spectrum;
    uniform shader falloff;
    uniform float2 size;
    uniform float radius;
    uniform float2 rotation;
    uniform float unit;

    half4 main(float2 coord) {
        float2 edge = max(-coord, coord - size);
        float distance = length(max(edge, 0.0)) + min(max(edge.x, edge.y), 0.0);
        float2 far = size - coord;
        if (max(coord.x, coord.y) < radius) distance = length(coord - radius) - radius;
        else if (max(far.x, coord.y) < radius) distance = length(float2(far.x, coord.y) - radius) - radius;
        else if (max(coord.x, far.y) < radius) distance = length(float2(coord.x, far.y) - radius) - radius;
        else if (max(far.x, far.y) < radius) distance = length(far - radius) - radius;
        float d = distance / unit;
        if (d <= -0.5 || d >= 0.57) return half4(0.0);
        float2 v = 2.0 * coord / size - 1.0;
        float2 direction = float2(v.y * rotation.x - v.x * rotation.y, -dot(v, rotation));
        return spectrum.eval(direction) * falloff.eval(float2(d, 0.0)).a;
    }
"""

private fun rgb(color: Long, opacity: Float): Int =
  AndroidColor.argb((255 * opacity).roundToInt(), ((color shr 16) and 0xFF).toInt(), ((color shr 8) and 0xFF).toInt(), (color and 0xFF).toInt())

/** The shader and its paint for one scheme: built once, its uniforms set for each frame. */
private class AliaRim(dark: Boolean) {
  private val shader = RuntimeShader(RimShader)
  private val paint = Paint().also { it.shader = shader }
  private val point = FloatArray(2)

  init {
    val from = SpectrumFalloff.first().first
    val to = SpectrumFalloff.last().first
    shader.setInputShader(
      "spectrum",
      SweepGradient(
        0f, 0f,
        IntArray(SpectrumLight.size) { rgb(if (dark) SpectrumLight[it].dark else SpectrumLight[it].light, SpectrumLight[it].opacity) },
        FloatArray(SpectrumLight.size) { SpectrumLight[it].offset + 0.5f },
      ),
    )
    shader.setInputShader(
      "falloff",
      LinearGradient(
        from, 0f, to, 0f,
        IntArray(SpectrumFalloff.size) { AndroidColor.argb((255 * SpectrumFalloff[it].second).roundToInt(), 255, 255, 255) },
        FloatArray(SpectrumFalloff.size) { (SpectrumFalloff[it].first - from) / (to - from) },
        Shader.TileMode.CLAMP,
      ),
    )
  }

  // The band the light is in (from half a unit inside the edge to its reach outside), as the ring between two
  // rounded rectangles: the shader returns nothing anywhere else, so it is not run there (the face of a composer is most
  // of its area). Rebuilt only when the outline changes.
  private val band = Path().apply { fillType = Path.FillType.EVEN_ODD }
  private val box = RectF()
  private var bandOf = floatArrayOf(-1f, -1f, -1f, -1f)

  /** Draws the light round a [width] by [height] outline of corner [radius], at [elapsed] milliseconds into the orbit, with [unit] as its distance. */
  fun draw(canvas: Canvas, width: Float, height: Float, radius: Float, unit: Float, elapsed: Long) {
    if (width <= 0f || height <= 0f || unit <= 0f) return
    val turn = orbitTurn(elapsed)
    edgePoint(turn, width, height, radius, point)
    val angle = atan2(2f * point[0] / width - 1f, 1f - 2f * point[1] / height)
    shader.setFloatUniform("size", width, height)
    shader.setFloatUniform("radius", radius)
    shader.setFloatUniform("rotation", cos(angle), sin(angle))
    shader.setFloatUniform("unit", unit)
    if (bandOf[0] != width || bandOf[1] != height || bandOf[2] != radius || bandOf[3] != unit) {
      bandOf = floatArrayOf(width, height, radius, unit)
      val reach = ceil(unit * Reach)
      val inner = unit * 0.5f
      band.rewind()
      box.set(-reach, -reach, width + reach, height + reach)
      band.addRoundRect(box, radius + reach, radius + reach, Path.Direction.CW)
      box.set(inner, inner, width - inner, height - inner)
      if (box.width() > 0f && box.height() > 0f) {
        val r = (radius - inner).coerceAtLeast(0f)
        band.addRoundRect(box, r, r, Path.Direction.CW)
      }
    }
    canvas.drawPath(band, paint)
  }
}

/** How far round the outline the light is, as a fraction of a lap: a steady turn with a smooth change of speed from 0.68 to 1.32 times the mean (the web's `spectrumPhase`). */
internal fun orbitTurn(elapsed: Long): Float {
  val t = (elapsed % OrbitMillis).toFloat() / OrbitMillis
  val tau = 2f * PI.toFloat()
  return t - 0.32f / tau * sin(tau * t)
}

/**
 * The point of a rounded rectangle's outline [turn] of a lap from where it starts (the top edge, tangent to the
 * upper-left corner), going clockwise, into [out] (x, y). All four corners have [radius]; a pill's is half its height.
 */
internal fun edgePoint(turn: Float, width: Float, height: Float, radius: Float, out: FloatArray) {
  val r = min(radius, min(width, height) / 2f)
  val top = width - 2f * r
  val side = height - 2f * r
  val quarter = PI.toFloat() * r / 2f
  var arc = (turn - kotlin.math.floor(turn)) * (2f * (top + side) + 4f * quarter)
  fun at(x: Float, y: Float) { out[0] = x; out[1] = y }
  if (arc < top) return at(r + arc, 0f)
  arc -= top
  if (r > 0f && arc < quarter) {
    val theta = arc / r
    return at(width - r + sin(theta) * r, r - cos(theta) * r)
  }
  arc -= quarter
  if (arc < side) return at(width, r + arc)
  arc -= side
  if (r > 0f && arc < quarter) {
    val theta = arc / r
    return at(width - r + cos(theta) * r, height - r + sin(theta) * r)
  }
  arc -= quarter
  if (arc < top) return at(width - r - arc, height)
  arc -= top
  if (r > 0f && arc < quarter) {
    val theta = arc / r
    return at(r - sin(theta) * r, height - r + cos(theta) * r)
  }
  arc -= quarter
  if (arc < side) return at(0f, height - r - arc)
  arc -= side
  if (r <= 0f) return at(0f, 0f)
  val theta = arc / r
  at(r - cos(theta) * r, r - sin(theta) * r)
}

/**
 * `.aliaLight(corner)`: Alia's light round the view, which must have the outline of [corner] (`Corner.full`, the
 * default, is a pill: half the view's height). It travels for one lap ([AwakeMillis]) when it appears and when the person comes
 * to it (a touch, a hover), then keeps its place and draws no frame, as on the DOM (`glass-motion.ts`); while [paused] is true
 * or the system's animations are off it rests. It is drawn over the view, round and into its edge, and takes no touch (it
 * watches the pointer without consuming it).
 */
fun Modifier.bloomAliaLight(corner: Dp? = Corner.full, paused: Boolean = false): Modifier {
  // `.aliaLight(on ? .full : none)`: a corner written as `none` draws no light, as on the DOM.
  if (corner == null) return this
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return this
  return composed {
    val dark = LocalDark.current
    // It travels only on the screen in front (a tab kept behind another, a screen under a pushed one, keeps its place): each step is a
    // frame of the window, and a light nobody sees cost every frame its GPU time.
    val travelling = !paused && ValueAnimator.areAnimatorsEnabled() && LocalRouteInFront.current
    val rim = remember(dark) { AliaRim(dark) }
    // The milliseconds into the orbit. A light that stops keeps its place and goes on from it.
    var elapsed by remember { mutableLongStateOf(RestMillis) }
    // Each wake (the first composition is its appearance, then a touch or a hover) moves it for one lap from where it is.
    var wakes by remember { mutableIntStateOf(1) }
    if (travelling) {
      LaunchedEffect(wakes) {
        val from = elapsed
        val begun = System.nanoTime()
        while (true) {
          val passed = (System.nanoTime() - begun) / 1_000_000L
          elapsed = from + passed
          if (passed >= AwakeMillis) break
          delay(1000L / Fps)
        }
      }
    }
    Modifier.pointerInput(Unit) {
      awaitPointerEventScope {
        while (true) {
          val event = awaitPointerEvent(PointerEventPass.Initial)
          if (event.type == PointerEventType.Press || event.type == PointerEventType.Enter) wakes++
        }
      }
    }.drawWithContent {
      drawContent()
      val radius = min(corner.toPx(), min(size.width, size.height) / 2f)
      val unit = min(size.height, UnitCap.toPx())
      drawIntoCanvas { canvas ->
        val native = canvas.nativeCanvas
        if (native.isHardwareAccelerated) rim.draw(native, size.width, size.height, radius, unit, elapsed)
      }
    }
  }
}

/**
 * `.aliaVoice(level, speaking, speaker)`: Alia's aqua light while a voice is heard. The DOM draws it on the surface's own layer
 * (`alia-voice.ts`); on Android the Gemies SDK paints it in the control's decoration (`AliaLauncherPaint`'s `aliaVoiceLight`),
 * so the modifier leaves the view as it is here. A speaker written as `none` is no light on every backend.
 */
@Suppress("UNUSED_PARAMETER")
fun Modifier.bloomAliaVoice(level: Double = -1.0, speaking: Boolean = true, speaker: String? = "alia"): Modifier = this
