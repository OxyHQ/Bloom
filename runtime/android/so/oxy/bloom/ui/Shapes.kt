package so.oxy.bloom.ui

import androidx.compose.animation.core.withInfiniteAnimationFrameNanos
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.asComposePath
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Base64

// Bloom's silhouettes and its spinner on Compose, drawn from the same tables as the DOM runtime
// (`ShapeTables.generated.kt`, baked from `runtime/web/src/shapes.ts` and `src/shape-morph`).

/** Bloom's silhouettes: a name's outline as a Compose [Shape], scaled to the box it outlines. */
object BloomShapes {
  private val parsed = HashMap<String, Pair<android.graphics.Path, Float>>()

  /** The outline of [name] in its own square and that square's side; null for the circle and a name Bloom has not. */
  @Synchronized
  internal fun outline(name: String?): Pair<android.graphics.Path, Float>? {
    if (name == null || name == "circle") return null
    parsed[name]?.let { return it }
    val (d, box) = when (name) {
      "squircle" -> ShapeTables.SQUIRCLE to 1f
      else -> (ShapeTables.PATHS[name] ?: return null) to ShapeTables.VIEW_BOX
    }
    val path = PathParser().parsePathString(d).toPath().asAndroidPath()
    return (path to box).also { parsed[name] = it }
  }

  /** The outline of [name] stretched to [size] (the circle's is the box's own oval). */
  fun path(name: String?, size: Size): Path {
    val (source, box) = outline(name) ?: return Path().apply {
      addOval(androidx.compose.ui.geometry.Rect(0f, 0f, size.width, size.height))
    }
    val out = android.graphics.Path(source)
    out.transform(android.graphics.Matrix().apply { setScale(size.width / box, size.height / box) })
    return out.asComposePath()
  }

  /** [name]'s silhouette as a [Shape]: the circle (and a name Bloom has not) is [CircleShape]. */
  fun of(name: String?): Shape = if (outline(name) == null) CircleShape else Silhouette(name!!)

  private class Silhouette(private val name: String) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline =
      Outline.Generic(path(name, size))

    override fun equals(other: Any?) = other is Silhouette && other.name == name
    override fun hashCode() = name.hashCode()
  }
}

/** `Avatar.shape`: one of Bloom's silhouettes (`ShapeTables`), the circle by default; its picture, initials and fill are cut to it. */
class AvatarShape(val name: String) {
  val shape: Shape get() = BloomShapes.of(name)

  override fun equals(other: Any?) = other is AvatarShape && other.name == name
  override fun hashCode() = name.hashCode()

  // The emitter names every shape by its spec spelling (`AvatarShape("4-sided-cookie")`); these are the runtime's own defaults.
  companion object {
    val circle = AvatarShape("circle")
    val squircle = AvatarShape("squircle")
  }
}

/**
 * `Shape(.heart)`: one of Bloom's silhouettes, [size] square. [fill] paints it (the text's colour
 * when nothing else is drawn), [stroke] draws a border [strokeWidth] wide inside its outline (the
 * outline's stroke at twice the width, clipped by the outline), [image] fills it with a picture cut to it.
 */
@Composable @androidx.compose.ui.UiComposable
fun Shape(
  name: String,
  modifier: Modifier = Modifier,
  size: Dp = 40.dp,
  fill: Color? = null,
  stroke: Color? = null,
  strokeWidth: Dp = 1.dp,
  image: String? = null,
  alt: String? = null,
) {
  val silhouette = BloomShapes.of(name)
  Box(modifier.size(size), contentAlignment = Alignment.Center) {
    val paint = fill ?: if (image == null && stroke == null) Colors.foreground else null
    if (paint != null || image != null) {
      Box(Modifier.size(size).clip(silhouette)) {
        if (paint != null) Canvas(Modifier.size(size)) { drawPath(BloomShapes.path(name, this.size), paint) }
        if (image != null) Image(image, alt, ContentFit.cover, modifier = Modifier.size(size))
      }
    }
    if (stroke != null) {
      Canvas(Modifier.size(size)) {
        val outline = BloomShapes.path(name, this.size)
        clipPath(outline) { drawPath(outline, stroke, style = Stroke(width = strokeWidth.toPx() * 2)) }
      }
    }
  }
}

// ---- the spinner ---------------------------------------------------------------------------------

/** The spinner's frames ([ShapeTables.FRAME_SEGMENTS]), decoded once: `[x0, y0, …]` per frame, in the frame box. */
private object SpinnerFrames {
  val points: FloatArray by lazy {
    val perSegment = ShapeTables.STEPS_PER_SEGMENT * ShapeTables.POINTS_PER_FRAME * 2
    val out = FloatArray(ShapeTables.FRAME_SEGMENTS.size * perSegment)
    ShapeTables.FRAME_SEGMENTS.forEachIndexed { s, text ->
      val words = ByteBuffer.wrap(Base64.getDecoder().decode(text)).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
      for (i in 0 until perSegment) {
        out[s * perSegment + i] = (words.get(i).toInt() and 0xffff) / ShapeTables.FRAME_SCALE - ShapeTables.FRAME_OFFSET
      }
    }
    out
  }

  /** The outline at [phase] (a fractional frame) blended from its two frames, scaled by [scale], written into [path]. */
  fun write(path: Path, phase: Float, scale: Float) {
    val pts = points
    val n = ShapeTables.POINTS_PER_FRAME
    val i = phase.toInt()
    val t = phase - i
    val a = i * n * 2
    val b = ((i + 1) % ShapeTables.FRAME_COUNT) * n * 2
    path.rewind()
    for (k in 0 until n) {
      val x = (pts[a + k * 2] + (pts[b + k * 2] - pts[a + k * 2]) * t) * scale
      val y = (pts[a + k * 2 + 1] + (pts[b + k * 2 + 1] - pts[a + k * 2 + 1]) * t) * scale
      if (k == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    path.close()
  }
}

/** One shape turns into the next in 650 ms; the whole of it turns once every 5 s (the DOM's `spinner.ts`). */
private const val MORPH_MS = 650f
private const val ROTATION_MS = 5000f

/**
 * Bloom's spinner, the one every node draws (`ProgressView`, `SpinnerIcon`, a busy `Button`, a
 * loading toast, pull to refresh): a solid shape that turns into the next shape of its loop while
 * the whole of it slowly turns, [diameter] square in [color]. Its own clock starts at its first
 * frame, at the loop's first shape, upright; the shapes may pass the box's corners as they turn.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomSpinner(diameter: Dp, color: Color, modifier: Modifier = Modifier) {
  var phase by remember { mutableFloatStateOf(0f) }
  var rotation by remember { mutableFloatStateOf(0f) }
  LaunchedEffect(Unit) {
    var last = -1L
    while (true) {
      withInfiniteAnimationFrameNanos { now ->
        val dt = if (last < 0) 0f else (now - last) / 1_000_000f
        last = now
        rotation = (rotation + dt * 360f / ROTATION_MS) % 360f
        phase = (phase + dt * ShapeTables.STEPS_PER_SEGMENT / MORPH_MS) % ShapeTables.FRAME_COUNT
      }
    }
  }
  val path = remember { Path() }
  Canvas(modifier.size(diameter)) {
    SpinnerFrames.write(path, phase, size.minDimension / ShapeTables.FRAME_BOX)
    rotate(rotation) { drawPath(path, color) }
  }
}

/** The spinner's side and its words' size at each rung (`xl` draws `lg`'s): the DOM's `LOADING_SIZES`. */
internal fun loadingSide(size: ControlSize): Dp = when (size) {
  ControlSize.xs -> 16.dp
  ControlSize.sm -> 20.dp
  ControlSize.md -> 24.dp
  ControlSize.lg, ControlSize.xl -> 44.dp
}

/**
 * `ProgressView()`, `Loading()`: Bloom's spinner in its tone's colour (the accent unless [tint] names
 * another, or [foreground] colours it), at its rung, centred in 16 of room.
 */
@Composable @androidx.compose.ui.UiComposable
fun ProgressView(
  size: ControlSize = ControlSize.md,
  foreground: Color? = null,
  modifier: Modifier = Modifier,
  tint: Tone = Tone.accent,
) {
  Box(modifier.padding(16.dp), contentAlignment = Alignment.Center) {
    BloomSpinner(loadingSide(size), foreground ?: tint.color)
  }
}

/** `Loading().style(…)`: centred in 16 of room (`spinner`), in the line's flow with no room of its own (`inline`), or a band across its container twice the spinner's height (`top`), as the DOM's. */
enum class LoadingStyle { spinner, top, inline }

/** `Loading()`: the same spinner as `ProgressView()`, in its `.style`'s room. */
@Composable @androidx.compose.ui.UiComposable
fun Loading(
  size: ControlSize = ControlSize.md,
  foreground: Color? = null,
  modifier: Modifier = Modifier,
  tint: Tone = Tone.accent,
  style: LoadingStyle = LoadingStyle.spinner,
) {
  when (style) {
    LoadingStyle.spinner -> ProgressView(size, foreground, modifier, tint)
    LoadingStyle.inline -> Box(modifier, contentAlignment = Alignment.Center) { BloomSpinner(loadingSide(size), foreground ?: tint.color) }
    LoadingStyle.top -> Box(modifier.fillMaxWidth().height(loadingSide(size) * 2), contentAlignment = Alignment.Center) {
      BloomSpinner(loadingSide(size), foreground ?: tint.color)
    }
  }
}

/** `SpinnerIcon()`: the spinner's glyph alone, [size] square (26 by default), in [tint] or the text's colour. */
@Composable @androidx.compose.ui.UiComposable
fun SpinnerIcon(modifier: Modifier = Modifier, size: Dp = 26.dp, tint: Color? = null, foreground: Color? = null) {
  // `.foregroundStyle(c)`: the spinner's ink, as an icon's.
  BloomSpinner(size, foreground ?: tint ?: LocalForeground.current ?: Colors.foreground, modifier)
}

/** A busy button's spinner at its size's glyph (16 compact, 20 regular, 24 large; 14, 18, 20, 20 and 24 on the older rungs): the DOM's `--bl-btn-spinner`. */
internal fun buttonSpinnerSide(size: ButtonSize): Dp = when (size) {
  ButtonSize.xs -> 14.dp
  ButtonSize.compact -> 16.dp
  ButtonSize.sm -> 18.dp
  ButtonSize.regular, ButtonSize.md, ButtonSize.lg -> 20.dp
  ButtonSize.large, ButtonSize.xl -> 24.dp
}

/** The spinner held at [phase] (a fractional frame of its loop), unturned: a pull to refresh before it spins. */
@Composable @androidx.compose.ui.UiComposable
internal fun BloomSpinnerStill(diameter: Dp, color: Color, phase: Float, modifier: Modifier = Modifier) {
  val path = remember { Path() }
  Canvas(modifier.size(diameter)) {
    SpinnerFrames.write(path, phase.coerceIn(0f, ShapeTables.FRAME_COUNT - 1f), size.minDimension / ShapeTables.FRAME_BOX)
    drawPath(path, color)
  }
}
