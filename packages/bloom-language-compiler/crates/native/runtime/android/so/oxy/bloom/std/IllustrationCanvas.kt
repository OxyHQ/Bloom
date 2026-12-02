package so.oxy.bloom.std

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.invisibleToUser
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import so.oxy.bloom.ui.BloomTheme

/** The theme's colours an illustration's roles mix toward (illustration-canvas.ts's palette). */
internal class IllustrationPalette(val surface: Int, val vivid: Int, val secondary: Int)

/** `#rgb`, `#rrggbb` or `#rrggbbaa` as 0xRRGGBB (alpha dropped, as `parseRgb`); `null` if not hex. */
internal fun illustrationRgb(hex: String): Int? {
  val h = hex.removePrefix("#")
  val full = when (h.length) {
    3 -> h.map { "$it$it" }.joinToString("")
    6 -> h
    8 -> h.substring(0, 6)
    else -> return null
  }
  return full.toIntOrNull(16)
}

private fun Color.rgb(): Int =
  ((red * 255f + 0.5f).toInt() shl 16) or ((green * 255f + 0.5f).toInt() shl 8) or (blue * 255f + 0.5f).toInt()

/** JavaScript's `Math.round`: halves go up. */
private fun jsRound(x: Double): Int = kotlin.math.floor(x + 0.5).toInt()

/**
 * A colour as `paintColor` resolves it: the hex itself, or with a role each channel
 * `round(base·(1−w) + role·w)`, w = strength / 100.
 */
internal fun illustrationColor(color: IllustrationColor, palette: IllustrationPalette): Color {
  val base = illustrationRgb(color.hex) ?: return Color.Black
  val role = color.role ?: return Color(0xFF000000.toInt() or base)
  val tint = when (role) {
    IllustrationRole.surface -> palette.surface
    IllustrationRole.vivid -> palette.vivid
    IllustrationRole.secondary -> palette.secondary
  }
  val w = color.strength / 100.0
  fun mix(shift: Int): Int {
    val b = (base shr shift) and 0xFF
    val t = (tint shr shift) and 0xFF
    return jsRound(b * (1 - w) + t * w).coerceIn(0, 255)
  }
  return Color(0xFF000000.toInt() or (mix(16) shl 16) or (mix(8) shl 8) or mix(0))
}

private fun IllustrationTransform.matrix(): Matrix =
  Matrix(
    floatArrayOf(
      a.toFloat(), b.toFloat(), 0f, 0f,
      c.toFloat(), d.toFloat(), 0f, 0f,
      0f, 0f, 1f, 0f,
      e.toFloat(), f.toFloat(), 0f, 1f,
    ),
  )

/** The art's paths, parsed once per art: each `d` and each group's clip (the union of its paths). */
internal class IllustrationPaths {
  private val paths = HashMap<String, Path>()
  private val clips = HashMap<List<String>, Path>()

  fun path(d: String): Path = paths.getOrPut(d) { PathParser().parsePathString(d).toPath() }

  fun clip(ds: List<String>): Path =
    clips.getOrPut(ds) {
      ds.drop(1).fold(path(ds[0])) { acc, d -> Path().apply { op(acc, path(d), PathOperation.Union) } }
    }
}

private fun IllustrationPaint.brush(palette: IllustrationPalette): Brush =
  when (this) {
    is IllustrationPaint.Solid -> SolidColor(illustrationColor(_0, palette))
    is IllustrationPaint.Linear ->
      Brush.linearGradient(
        *stops.map { it.offset.toFloat() to illustrationColor(it.color, palette) }.toTypedArray(),
        start = Offset(x1.toFloat(), y1.toFloat()),
        end = Offset(x2.toFloat(), y2.toFloat()),
        tileMode = TileMode.Clamp,
      )
  }

private fun DrawScope.drawNode(node: IllustrationNode, paths: IllustrationPaths, palette: IllustrationPalette) {
  when (node) {
    is IllustrationNode.Path -> {
      val p = node._0
      val draw: DrawScope.() -> Unit = {
        val path = paths.path(p.d)
        p.fill?.let { drawPath(path, it.brush(palette)) }
        p.stroke?.let {
          drawPath(
            path,
            it.paint.brush(palette),
            style = Stroke(width = it.width.toFloat(), cap = StrokeCap.Butt, join = StrokeJoin.Round),
          )
        }
      }
      val t = p.transform
      if (t == null) draw() else withTransform({ transform(t.matrix()) }, draw)
    }
    is IllustrationNode.Group -> {
      val g = node._0
      val t = g.transform
      if (t == null && g.clip.isEmpty()) {
        g.children.forEach { drawNode(it, paths, palette) }
      } else {
        // SVG: the group's transform first, then its clip in the group's own coordinates.
        withTransform({
          if (t != null) transform(t.matrix())
          if (g.clip.isNotEmpty()) clipPath(paths.clip(g.clip))
        }) { g.children.forEach { drawNode(it, paths, palette) } }
      }
    }
  }
}

/** Draws [art] into this scope's size, fitted as `preserveAspectRatio="xMidYMid meet"`. */
internal fun DrawScope.drawIllustration(art: Illustration, palette: IllustrationPalette, paths: IllustrationPaths) {
  if (art.width <= 0.0 || art.height <= 0.0) return
  val w = size.width
  val h = size.height
  val s = minOf(w / art.width.toFloat(), h / art.height.toFloat())
  withTransform({
    translate((w - art.width.toFloat() * s) / 2f, (h - art.height.toFloat() * s) / 2f)
    scale(s, s, pivot = Offset.Zero)
  }) { art.nodes.forEach { drawNode(it, paths, palette) } }
}

/**
 * `IllustrationView(art, size:)`: the art in a `size`-point square, hidden from accessibility, its
 * roles mixed toward the theme's surface (`primaryLight`), vivid and secondary colours, as
 * illustration-canvas.ts draws it through react-native-svg.
 */
@Composable
fun illustrationCanvas(art: Illustration, size: Double) {
  val theme = BloomTheme.palette
  val palette = IllustrationPalette(theme.surface.rgb(), theme.vivid.rgb(), theme.secondary.rgb())
  val paths = remember(art) { IllustrationPaths() }
  Canvas(Modifier.size(size.dp).semantics { invisibleToUser() }) { drawIllustration(art, palette, paths) }
}
