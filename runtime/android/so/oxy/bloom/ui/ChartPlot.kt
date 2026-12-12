// `ChartPlot(series, $hovered)`: a cartesian chart's plot, as the DOM draws it (`chart-plot.ts`): each series' line as fractions of
// the plot's height (0 its floor, 1 its top), one value per category spread edge to edge across its content box (its `.padding` insets
// it, and what it draws may reach into that padding), drawn in its own canvas:
//
//   grid     `gridLines`: a 1 dp dashed (4 4) line across at each fraction, in the muted fill
//   areas    each series' band in order: stacked on the series before it (`stacked`, the card hands the running totals), from the
//            floor (`overlap`) or one fill under a line (`line`), filled with its colour fading down (55% to 4% at 60%, 40% to 4%
//            overlapping, 32% to nothing under a line); its top 2 dp in the colour's emphasis (its colour under a line, a run of
//            zeros dashed 5 5 in the tertiary text)
//   cursor   at the hovered category, a 1 dp dashed (4 4) rule from the plot's top to its floor in the border colour
//   dots     one per series on its line, 4 dp round in the emphasis (the tertiary text on a line's zero) under a 2 dp ring in the card
//            fill centred on its edge, as an SVG stroke is
//
// `palette` is the chart colour of the first series (`chart<n>`), the next series the next. A pointer over the plot, or a finger
// pressed and drawn across it, sets `hovered` to the nearest category; leaving it or lifting the finger sets `null`. The paths are
// built from the size and the data each frame they change; nothing else recomposes.
package so.oxy.bloom.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

/** How a plot's series lie: stacked on one another, each from the floor, or one fill under a line with its zeros dashed. */
enum class ChartPlotStyle { stacked, overlap, line }

/** The runs of a line: a run of zeros (dashed) and the runs between (solid, reaching one point into the zeros at each side). */
internal data class ChartRun(val dashed: Boolean, val from: Int, val to: Int)

internal fun chartIdleRuns(values: List<Double>): List<ChartRun> {
  val runs = ArrayList<ChartRun>()
  var i = 0
  while (i < values.size) {
    val zero = values[i] == 0.0
    var end = i
    while (end + 1 < values.size && (values[end + 1] == 0.0) == zero) end++
    runs += if (zero) ChartRun(true, i, end) else ChartRun(false, maxOf(0, i - 1), minOf(values.size - 1, end + 1))
    i = end + 1
  }
  return runs
}

/** The category nearest to [x] on a scale whose [count] categories run from [left] to [right]. */
internal fun chartNearestIndex(x: Float, count: Int, left: Float, right: Float): Int {
  if (count <= 1) return 0
  val step = (right - left) / (count - 1)
  return Math.round((x - left) / step).coerceIn(0, count - 1)
}

/** [points] appended to [path] as straight segments or a monotone cubic, from where the path is (or moving to the first). */
private fun appendLine(path: Path, points: List<Offset>, curved: Boolean, move: Boolean) {
  if (points.isEmpty()) return
  if (move) path.moveTo(points[0].x, points[0].y) else path.lineTo(points[0].x, points[0].y)
  if (!curved || points.size <= 2) {
    for (i in 1 until points.size) path.lineTo(points[i].x, points[i].y)
    return
  }
  val t = monotoneTangents(points)
  for (i in 1 until points.size) {
    val a = points[i - 1]
    val b = points[i]
    val dx = (b.x - a.x) / 3
    path.cubicTo(a.x + dx, a.y + dx * t[i - 1], b.x - dx, b.y - dx * t[i], b.x, b.y)
  }
}

/** The theme's chart colour [n] (1 … 9, wrapping), or its emphasis. */
@Composable @androidx.compose.ui.UiComposable
private fun chartColor(n: Int, emphasis: Boolean): Color {
  val p = BloomTheme.palette
  return when (((n - 1) % 9 + 9) % 9 + 1) {
    1 -> if (emphasis) p.chart1Active else p.chart1
    2 -> if (emphasis) p.chart2Active else p.chart2
    3 -> if (emphasis) p.chart3Active else p.chart3
    4 -> if (emphasis) p.chart4Active else p.chart4
    5 -> if (emphasis) p.chart5Active else p.chart5
    6 -> if (emphasis) p.chart6Active else p.chart6
    7 -> if (emphasis) p.chart7Active else p.chart7
    8 -> if (emphasis) p.chart8Active else p.chart8
    else -> if (emphasis) p.chart9Active else p.chart9
  }
}

@Composable @androidx.compose.ui.UiComposable
fun ChartPlot(
  series: List<List<Double>>,
  hovered: Binding<Long?>? = null,
  style: ChartPlotStyle = ChartPlotStyle.stacked,
  shape: ChartShape = ChartShape.curved,
  gridLines: List<Double> = emptyList(),
  palette: Number = 1,
  modifier: Modifier = Modifier,
) {
  var own by remember { mutableStateOf<Int?>(null) }
  val active = if (hovered != null) hovered.value?.toInt() else own
  val first = palette.toInt().coerceAtLeast(1)
  val tones = series.indices.map { chartColor(first + it, false) }
  val emphases = series.indices.map { chartColor(first + it, true) }
  val gridInk = Colors.mutedFill
  val cursorInk = Colors.border
  val idleInk = Colors.textTertiary
  val ring = Colors.card
  val curved = shape == ChartShape.curved
  val line = style == ChartPlotStyle.line
  val count = series.maxOfOrNull { it.size } ?: 0
  fun set(i: Int?) {
    if (i == active) return
    own = i
    hovered?.set?.invoke(i?.toLong())
  }
  Box(
    modifier
      .fillMaxWidth()
      .semantics { role = Role.Image }
      .pointerInput(count) {
        awaitPointerEventScope {
          while (true) {
            val event = awaitPointerEvent()
            val change = event.changes.firstOrNull() ?: continue
            val p = change.position
            val inside = p.x >= 0f && p.x <= size.width && p.y >= 0f && p.y <= size.height
            when {
              event.type == PointerEventType.Exit -> set(null)
              event.type == PointerEventType.Release && change.type != PointerType.Mouse -> set(null)
              count == 0 -> Unit
              inside -> set(chartNearestIndex(p.x, count, 0f, size.width.toFloat()))
              else -> set(null)
            }
          }
        }
      }
      .drawBehind {
        val w = size.width
        val h = size.height
        val x = { i: Int -> if (count <= 1) w / 2f else i * w / (count - 1) }
        val y = { f: Double -> (h - f * h).toFloat() }
        val dash = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 4.dp.toPx()))
        for (f in gridLines) {
          val gy = y(f)
          drawLine(gridInk, Offset(0f, gy), Offset(w, gy), strokeWidth = 1.dp.toPx(), pathEffect = dash)
        }
        val tops = series.map { values -> values.mapIndexed { i, v -> Offset(x(i), y(v)) } }
        val stroke = Stroke(width = 2.dp.toPx())
        series.forEachIndexed { s, values ->
          val below = if (style == ChartPlotStyle.stacked && s > 0) series[s - 1] else null
          val floor = values.indices.map { i -> Offset(x(i), y(below?.getOrNull(i) ?: 0.0)) }
          val top = tops[s]
          if (top.isEmpty()) return@forEachIndexed
          val band = Path()
          appendLine(band, top, curved, move = true)
          appendLine(band, floor.reversed(), curved, move = false)
          band.close()
          val bounds = band.getBounds()
          val peak = if (line) 0.32f else if (style == ChartPlotStyle.overlap) 0.4f * 0.6f else 0.55f * 0.6f
          val foot = if (line) 0f else 0.04f * 0.6f
          drawPath(
            band,
            Brush.verticalGradient(
              listOf(tones[s].copy(alpha = peak), tones[s].copy(alpha = foot)),
              startY = bounds.top,
              endY = bounds.bottom,
            ),
          )
          if (!line) {
            val path = Path()
            appendLine(path, top, curved, move = true)
            drawPath(path, emphases[s], style = stroke)
          } else {
            for (run in chartIdleRuns(values)) {
              val path = Path()
              appendLine(path, top.subList(run.from, run.to + 1), curved, move = true)
              if (run.dashed) {
                val dashed = Stroke(width = 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 5.dp.toPx())))
                drawPath(path, idleInk, style = dashed)
              } else {
                drawPath(path, tones[s], style = stroke)
              }
            }
          }
        }
        val at = active
        if (at != null && at in 0 until count) {
          val cx = x(at)
          drawLine(cursorInk, Offset(cx, 0f), Offset(cx, h), strokeWidth = 1.dp.toPx(), pathEffect = dash)
          series.forEachIndexed { s, values ->
            val p = tops[s].getOrNull(at) ?: return@forEachIndexed
            val idle = line && values[at] == 0.0
            drawCircle(ring, radius = 5.dp.toPx(), center = p)
            drawCircle(if (idle) idleInk else emphases[s], radius = 3.dp.toPx(), center = p)
          }
        }
      },
  )
}
