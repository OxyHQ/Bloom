// `stdlib/Bloom/Illustration.bloom`'s extern for the kotlin-compose backend: `IllustrationView(art,
// size:)` draws the tree on a Compose Canvas, as `illustration-canvas.ts` draws it as an inline
// `<svg>` on the web. The art's paths are parsed once per illustration and painted once per theme:
// a role is the theme's `primaryLight` (`surface`), `vivid` (else the host's `tint`),
// `secondary` or `primary`, each the host's colour when it hands one over, else the palette's.
package so.oxy.bloom.std

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.layout.layout
import so.oxy.bloom.ui.BloomTheme
import so.oxy.bloom.ui.LocalThemeColors

/**
 * `art` fitted whole and centred in a `width` × `height` dp box (SVG's `xMidYMid meet`; a square unless the view asks for its art's
 * aspect), hidden from accessibility. The box keeps its size in a smaller room (SwiftUI's `.frame`), its top-leading corner where the
 * room's is and the rest past its trailing and bottom edges for the parent to clip: `Modifier.size` shrank it to the room, which scaled
 * the art down and moved it (a story's drawing, a square as tall as the 9:16 frame, came out at 0.56 of the finger's place).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun illustrationCanvas(art: Illustration, width: Double, height: Double) {
  val host = LocalThemeColors.current
  val palette = BloomTheme.palette
  val surface = host["primaryLight"]?.let { Color(it) } ?: palette.surface
  val vivid = (host["vivid"] ?: host["tint"])?.let { Color(it) } ?: palette.vivid
  val secondary = host["secondary"]?.let { Color(it) } ?: palette.secondary
  val primary = host["primary"]?.let { Color(it) } ?: palette.primary
  val shapes = remember(art) { art.nodes.map(::shape) }
  val roles = IntArray(4).also {
    it[IllustrationRole.surface.ordinal] = surface.toArgb() and 0xffffff
    it[IllustrationRole.vivid.ordinal] = vivid.toArgb() and 0xffffff
    it[IllustrationRole.secondary.ordinal] = secondary.toArgb() and 0xffffff
    it[IllustrationRole.primary.ordinal] = primary.toArgb() and 0xffffff
  }
  val painted = remember(shapes, roles[0], roles[1], roles[2], roles[3]) { shapes.map { it.painted(roles) } }
  Canvas(Modifier.keepSize(width, height).clearAndSetSemantics {}) {
    if (art.width <= 0.0 || art.height <= 0.0) return@Canvas
    val s = minOf(this.size.width / art.width.toFloat(), this.size.height / art.height.toFloat())
    translate((this.size.width - art.width.toFloat() * s) / 2f, (this.size.height - art.height.toFloat() * s) / 2f) {
      scale(s, s, pivot = Offset.Zero) { painted.forEach { draw(it) } }
    }
  }
}

/** A node with its outlines parsed, its paints still the art's. */
private sealed interface Shape {
  fun painted(roles: IntArray): Drawn
}

private class PathShape(val path: Path, val source: IllustrationPath, val matrix: Matrix?) : Shape {
  override fun painted(roles: IntArray) = Drawn.Fill(
    path,
    source.fill?.let { brush(it, roles) },
    source.stroke?.let { brush(it.paint, roles) },
    source.stroke?.width?.toFloat() ?: 0f,
    matrix,
  )
}

private class GroupShape(val matrix: Matrix?, val clip: Path?, val children: List<Shape>) : Shape {
  override fun painted(roles: IntArray) = Drawn.Group(matrix, clip, children.map { it.painted(roles) })
}

/** A node as drawn. */
private sealed interface Drawn {
  class Fill(val path: Path, val fill: Brush?, val stroke: Brush?, val width: Float, val matrix: Matrix?) : Drawn
  class Group(val matrix: Matrix?, val clip: Path?, val children: List<Drawn>) : Drawn
}

private fun shape(node: IllustrationNode): Shape = when (node) {
  is IllustrationNode.Path -> PathShape(parse(node._0.d), node._0, node._0.transform?.let(::matrix))
  is IllustrationNode.Group -> {
    val g = node._0
    // The clip is the union of its outlines, in the group's own coordinates (after its transform).
    val clip = g.clip.map(::parse).reduceOrNull { acc, p -> Path().apply { op(acc, p, PathOperation.Union) } }
    GroupShape(g.transform?.let(::matrix), clip, g.children.map(::shape))
  }
}

private fun parse(d: String): Path = PathParser().parsePathString(d).toPath()

/** SVG's `matrix(a b c d e f)`: (x, y) is drawn at (a·x + c·y + e, b·x + d·y + f). */
private fun matrix(t: IllustrationTransform): Matrix = Matrix(
  floatArrayOf(
    t.a.toFloat(), t.b.toFloat(), 0f, 0f,
    t.c.toFloat(), t.d.toFloat(), 0f, 0f,
    0f, 0f, 1f, 0f,
    t.e.toFloat(), t.f.toFloat(), 0f, 1f,
  ),
)

private fun color(c: IllustrationColor, roles: IntArray): Color {
  val role = c.role?.let { roles[it.ordinal] }
  return illustrationBlend(c.hex, role, c.strength)?.let { Color(it) } ?: Color.Black
}

/** A paint as a brush; a linear gradient in the path's own coordinates, padded past its ends. */
private fun brush(p: IllustrationPaint, roles: IntArray): Brush = when (p) {
  is IllustrationPaint.Solid -> SolidColor(color(p._0, roles))
  is IllustrationPaint.Linear -> {
    // SVG clamps each stop's offset to [0, 1] and to at least the one before it.
    var last = 0f
    val stops = p.stops.map { stop ->
      last = maxOf(last, stop.offset.toFloat().coerceIn(0f, 1f))
      last to color(stop.color, roles)
    }
    when (stops.size) {
      0 -> SolidColor(Color.Transparent)
      1 -> SolidColor(stops[0].second)
      else -> Brush.linearGradient(
        *stops.toTypedArray(),
        start = Offset(p.x1.toFloat(), p.y1.toFloat()),
        end = Offset(p.x2.toFloat(), p.y2.toFloat()),
        tileMode = TileMode.Clamp,
      )
    }
  }
}

private fun DrawScope.draw(node: Drawn) {
  when (node) {
    is Drawn.Fill -> transformed(node.matrix) {
      node.fill?.let { drawPath(node.path, it) }
      node.stroke?.let { drawPath(node.path, it, style = Stroke(width = node.width, join = StrokeJoin.Round)) }
    }
    is Drawn.Group -> transformed(node.matrix) {
      val clip = node.clip
      if (clip == null) node.children.forEach { draw(it) }
      else clipPath(clip, ClipOp.Intersect) { node.children.forEach { draw(it) } }
    }
  }
}

private inline fun DrawScope.transformed(m: Matrix?, crossinline block: DrawScope.() -> Unit) {
  if (m == null) block() else withTransform({ transform(m) }) { block() }
}

/** A `w` × `h` dp box however small its room: measured at its size, laid out as what the room takes, placed at its top-leading corner. */
private fun Modifier.keepSize(w: Double, h: Double): Modifier = layout { measurable, constraints ->
  val wide = w.dp.roundToPx().coerceAtLeast(0)
  val tall = h.dp.roundToPx().coerceAtLeast(0)
  val placeable = measurable.measure(androidx.compose.ui.unit.Constraints.fixed(wide, tall))
  val width = wide.coerceIn(constraints.minWidth, constraints.maxWidth)
  val height = tall.coerceIn(constraints.minHeight, constraints.maxHeight)
  layout(width, height) { placeable.place(0, 0) }
}
