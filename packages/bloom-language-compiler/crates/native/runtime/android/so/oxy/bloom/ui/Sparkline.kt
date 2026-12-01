// Bloom's `Sparkline` for the kotlin-compose backend (ADR 0003), drawn as Bloom's React Native
// component draws it on Android (`src/chart-cards/primitives/Sparkline.tsx`): its geometry is
// SparklineGeometry.kt's, its colours the chart card palette's (`src/chart-cards/palette.ts`).
@file:Suppress("EnumEntryName")

package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Which colour the line takes (`SparklineTone`): status tones for a trend, the chart blue for plain data. */
enum class SparklineTone { accent, positive, negative, neutral }

/** The line's shape (`chartShape`): monotone (`curved`) or straight segments (`sharp`). */
enum class ChartShape { curved, sharp }

/** WCAG AA for body text (`AA_TEXT`): the neutral line is the chart card's tertiary text. */
private const val AA_TEXT = 4.5

/** The fill's gradient: the line colour at 24% at the top of the area, 0% at the floor. */
private const val FILL_TOP_OPACITY = 0.24f

/**
 * The line's colour for `tone` (`Sparkline.tsx`'s `stroke`): `accent` is `chart-6-active`, `positive`
 * and `negative` the success and error subtle accents (`success-text`, `error-text`), `neutral` the
 * chart card's `textTertiary`: the theme's text over the surface the sparkline sits on and the inner
 * fill above it, at 4.5:1 on both (`quietTextOver([surface, inner], text, AA_TEXT)`).
 */
@Composable
@ReadOnlyComposable
private fun sparklineStroke(tone: SparklineTone): Color {
  val p = BloomTheme.palette
  return when (tone) {
    SparklineTone.accent -> p.chart6Active
    SparklineTone.positive -> p.successText
    SparklineTone.negative -> p.errorText
    SparklineTone.neutral -> {
      val surface = Rgba.of(Colors.surfaceFill)
      val text = Rgba.of(Colors.foreground)
      val inner = surfaceFillOn(surface, text, LocalDark.current)
      quietTextOver(listOf(surface, inner), text, AA_TEXT).color
    }
  }
}

/** The commands as a Compose path, each coordinate from dp to pixels. */
private fun sparkPath(commands: List<SparkCommand>, density: Float): Path {
  val path = Path()
  for (c in commands) {
    val v = c.coords
    fun at(i: Int) = (v[i] * density).toFloat()
    when (c.op) {
      'M' -> path.moveTo(at(0), at(1))
      'L' -> path.lineTo(at(0), at(1))
      'C' -> path.cubicTo(at(0), at(1), at(2), at(3), at(4), at(5))
      'Z' -> path.close()
    }
  }
  return path
}

/**
 * `Sparkline(values)`: a tiny axis-less trend line for a KPI tile or a table cell, the chart cards'
 * monotone curve scaled to its own min–max (`src/chart-cards/primitives/Sparkline.tsx`).
 *
 * - `width × height` (72 × 28), the points inset by the stroke plus one so it is never clipped; fewer
 *   than two values draw nothing, a flat series sits on the middle line;
 * - `.tint()`: the line's colour ([SparklineTone], `accent` by default); [color] wins over it;
 * - `.shape(.sharp)`: straight segments instead of the monotone curve;
 * - `.filled(false)`: no gradient under the line (the line colour, 24% at the top of the area to 0%
 *   at the floor);
 * - the stroke `strokeWidth` (1.5) wide, with round caps and joins.
 *
 * Decorative and hidden from assistive technology, unless `.label()` names it: then an image.
 */
@Composable
fun Sparkline(
  data: List<Number>,
  width: Dp = 72.dp,
  height: Dp = 28.dp,
  tint: SparklineTone = SparklineTone.accent,
  color: Color? = null,
  filled: Boolean = true,
  shape: ChartShape = ChartShape.curved,
  strokeWidth: Double = 1.5,
  label: String? = null,
  modifier: Modifier = Modifier,
) {
  val stroke = color ?: sparklineStroke(tint)
  val w = width.value.toDouble()
  val h = height.value.toDouble()
  val values = data.map { it.toDouble() }
  val curved = shape == ChartShape.curved
  val points = remember(values, w, h, strokeWidth) { sparklinePoints(values, w, h, strokeWidth + 1) }
  val line = remember(points, curved) { sparklineLine(points, curved) }
  val area = remember(points, h, curved, filled) { if (filled) sparklineArea(points, h, curved) else emptyList() }
  // The gradient spans the area's bounding box: from its highest point (the curve never overshoots
  // a value) down to the floor.
  val top = points.minOfOrNull { it.y } ?: 0.0
  val a11y = if (label != null) {
    Modifier.clearAndSetSemantics {
      contentDescription = label
      role = Role.Image
    }
  } else {
    Modifier.clearAndSetSemantics {}
  }
  Box(modifier.size(width, height).then(a11y)) {
    if (points.size > 1) {
      // As React Native's SVG: drawn at its own size from the top-left, whatever frame it is in.
      Canvas(Modifier.wrapContentSize(Alignment.TopStart, unbounded = true).size(width, height)) {
        if (area.isNotEmpty()) {
          drawPath(
            sparkPath(area, density),
            Brush.verticalGradient(
              0f to stroke.copy(alpha = stroke.alpha * FILL_TOP_OPACITY),
              1f to stroke.copy(alpha = 0f),
              startY = (top * density).toFloat(),
              endY = (h * density).toFloat(),
            ),
          )
        }
        drawPath(
          sparkPath(line, density),
          stroke,
          style = Stroke(width = (strokeWidth * density).toFloat(), cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
      }
    }
  }
}
