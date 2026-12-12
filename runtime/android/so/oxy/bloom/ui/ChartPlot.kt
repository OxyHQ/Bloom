// `ChartPlot(series, $hovered)`: a cartesian chart's plot, as the DOM draws it (`chart-plot.ts`): each series' line as fractions of
// the plot's height (0 its floor, 1 its top), one value per category spread edge to edge across its content box (its `.padding` insets
// it, and what it draws may reach into that padding), drawn in its own canvas:
//
//   grid       `gridLines`: a 1 dp dashed (4 4) line across at each fraction, in the muted fill
//   reference  `referenceLine`: a 1 dp dashed (2 3) line across there, in the tertiary text (a price's previous close)
//   areas      each series' band in order: stacked on the series before it (`stacked`, the card hands the running totals), from the
//              floor (`overlap`) or one fill under a line (`line`), filled with its colour fading down (55% to 4% at 60%, 40% to 4%
//              overlapping, 32% to nothing under a line); its top 2 dp in the colour's emphasis (its colour under a line, a run of
//              zeros dashed 5 5 in the tertiary text)
//   bars       `bars`: one bar per category from the floor up to its fraction (a price's volume), 60% of a category's step wide
//              (1 to 6 dp), in the tertiary text at 35%
//   cursor     at the hovered category, a 1 dp dashed (4 4) rule from the plot's top to its floor in the border colour
//   dots       one per series on its line, 4 dp round in the emphasis (the tertiary text on a line's zero) under a 2 dp ring in the
//              card fill centred on its edge, as an SVG stroke is
//   label      `labels`: the hovered category's words 4 dp over the plot's top, centred on the cursor and kept inside the plot
//              (caption 1 medium, tabular, in the muted text)
//
// `palette` is the chart colour of the first series (`chart<n>`), the next series the next; `tint` gives the first series a
// sparkline's tone instead (a price up or down). It moves as the web's does (`PlotMotion.kt`): its first data is drawn in from its
// leading edge, new data morphs from the lines it shows, neither with the system's animations off; each frame only redraws. With
// `hovered` it scrubs (`plotScrub`): a pointer over the plot, or a finger pressed and drawn across it, sets `hovered` to the
// nearest category (a haptic tick on each), leaving it or lifting the finger sets `null`; focused, the arrow keys move it; to
// TalkBack it is a slider whose value is the category's label.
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
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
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

/** A sparkline's tone, as its line takes it: a chart plot's `tint`. */
@Composable @androidx.compose.ui.UiComposable
internal fun sparklineToneColor(tone: SparklineTone): Color =
  when (tone) {
    SparklineTone.positive -> Colors.successText
    SparklineTone.negative -> Colors.errorText
    SparklineTone.neutral -> Colors.textTertiary
    SparklineTone.accent -> BloomTheme.palette.chart6Active
  }

@Composable @androidx.compose.ui.UiComposable
fun ChartPlot(
  series: List<List<Double>>,
  hovered: Binding<Long?>? = null,
  style: ChartPlotStyle = ChartPlotStyle.stacked,
  shape: ChartShape = ChartShape.curved,
  gridLines: List<Double> = emptyList(),
  palette: Number = 1,
  // `.tint(.positive)`: the first series in a sparkline's tone (a price up, down or neither) rather than its chart colour.
  tint: SparklineTone? = null,
  // `.referenceLine(0.5)`: a price's previous close, dashed across at that fraction of the height.
  referenceLine: Double? = null,
  // `.bars([…])`: one bar per category, a fraction of the height (a price's volume).
  bars: List<Double> = emptyList(),
  // `.labels([…])`: each category's words, shown over the cursor while it is hovered and read as the slider's value.
  labels: List<String> = emptyList(),
  modifier: Modifier = Modifier,
) {
  var own by remember { mutableStateOf<Int?>(null) }
  val active = if (hovered != null) hovered.value?.toInt() else own
  val first = palette.toInt().coerceAtLeast(1)
  val toned = tint?.let { sparklineToneColor(it) }
  val tones = series.indices.map { if (it == 0 && toned != null) toned else chartColor(first + it, false) }
  val emphases = series.indices.map { if (it == 0 && toned != null) toned else chartColor(first + it, true) }
  val gridInk = Colors.mutedFill
  val cursorInk = Colors.border
  val idleInk = Colors.textTertiary
  val ring = Colors.card
  val labelStyle = Font.caption1.copy(
    fontWeight = androidx.compose.ui.text.font.FontWeight.Medium,
    fontFeatureSettings = "tnum",
    color = Colors.muted,
    fontFamily = BloomFonts.sans(),
  )
  val measurer = rememberTextMeasurer()
  val curved = shape == ChartShape.curved
  val line = style == ChartPlotStyle.line
  val count = series.maxOfOrNull { it.size } ?: 0
  val targets = series.map { plotSeries(it) } + if (bars.isNotEmpty()) listOf(plotSeries(bars)) else emptyList()
  val motion = rememberPlotMotion(targets, curved)
  fun set(i: Int?) {
    if (i == active) return
    own = i
    hovered?.set?.invoke(i?.toLong())
  }
  val scrub = if (hovered == null) {
    Modifier
  } else {
    Modifier.plotScrub(
      count = count,
      current = active,
      choose = ::set,
      pick = { p, size ->
        val inside = p.x >= 0f && p.x <= size.width && p.y >= 0f && p.y <= size.height
        if (inside) chartNearestIndex(p.x, count, 0f, size.width.toFloat()) else null
      },
      valueText = { labels.getOrNull(it) },
    )
  }
  Box(
    modifier
      .fillMaxWidth()
      // A plot that scrubs is a slider (`plotScrub`), one that does not an image.
      .then(if (hovered == null) Modifier.semantics { role = Role.Image } else scrub)
      .drawBehind {
        val now = motion.read()
        val shown = now.shown
        val w = size.width
        val h = size.height
        val x = { i: Int -> if (count <= 1) w / 2f else i * w / (count - 1) }
        val xOf = { f: Double -> (f * w).toFloat() }
        val y = { f: Double -> (h - f * h).toFloat() }
        val points = { s: PlotSeries -> List(s.size) { i -> Offset(xOf(s.xs[i]), y(s.ys[i])) } }
        val dash = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 4.dp.toPx()))
        for (f in gridLines) {
          val gy = y(f)
          drawLine(gridInk, Offset(0f, gy), Offset(w, gy), strokeWidth = 1.dp.toPx(), pathEffect = dash)
        }
        if (referenceLine != null && referenceLine.isFinite()) {
          val ry = y(referenceLine)
          val short = PathEffect.dashPathEffect(floatArrayOf(2.dp.toPx(), 3.dp.toPx()))
          drawLine(idleInk, Offset(0f, ry), Offset(w, ry), strokeWidth = 1.dp.toPx(), pathEffect = short)
        }
        // The draw-in: the bands, lines and bars shown up to `reveal` of the width, from the leading edge.
        val revealed = now.reveal < 1.0
        val reach = 8.dp.toPx()
        val body = {
          val tops = series.indices.map { s -> points(shown.getOrNull(s) ?: PlotSeries.NONE) }
          val stroke = Stroke(width = 2.dp.toPx())
          series.forEachIndexed { s, values ->
            val top = tops[s]
            if (top.isEmpty()) return@forEachIndexed
            val below = if (style == ChartPlotStyle.stacked && s > 0) shown.getOrNull(s - 1) else null
            val floor = below?.let { points(it) } ?: top.map { Offset(it.x, y(0.0)) }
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
              // A line's idle runs are the data's (a category's), read along the line as it is now.
              val xs = shown.getOrNull(s)?.xs ?: DoubleArray(0)
              for (run in chartIdleRuns(values)) {
                val from = plotCategoryX(run.from, values.size)
                val to = plotCategoryX(run.to, values.size)
                val part = top.filterIndexed { i, _ -> xs[i] >= from - 1e-9 && xs[i] <= to + 1e-9 }
                val path = Path()
                appendLine(path, part, curved, move = true)
                if (run.dashed) {
                  val dashed = Stroke(width = 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 5.dp.toPx())))
                  drawPath(path, idleInk, style = dashed)
                } else {
                  drawPath(path, tones[s], style = stroke)
                }
              }
            }
          }
          val barLine = if (bars.isNotEmpty()) shown.getOrNull(series.size) else null
          if (barLine != null) {
            val step = if (bars.size <= 1) w else w / (bars.size - 1)
            val bw = minOf(6.dp.toPx(), maxOf(1.dp.toPx(), step * 0.6f))
            for (i in bars.indices) {
              val bx = if (bars.size <= 1) w / 2f else i * w / (bars.size - 1)
              val bh = (maxOf(0.0, seriesAt(barLine, plotCategoryX(i, bars.size), false)) * h).toFloat()
              drawRect(idleInk.copy(alpha = 0.35f), Offset(bx - bw / 2, h - bh), Size(bw, bh))
            }
          }
        }
        if (revealed) {
          clipRect(left = -reach, top = -h, right = (now.reveal * w).toFloat(), bottom = 2 * h) { body() }
        } else {
          body()
        }
        val at = active
        if (at != null && at in 0 until count) {
          val cx = x(at)
          drawLine(cursorInk, Offset(cx, 0f), Offset(cx, h), strokeWidth = 1.dp.toPx(), pathEffect = dash)
          series.forEachIndexed { s, values ->
            val line0 = shown.getOrNull(s) ?: return@forEachIndexed
            if (at >= values.size) return@forEachIndexed
            val p = Offset(cx, y(seriesAt(line0, plotCategoryX(at, count), curved)))
            val idle = line && values[at] == 0.0
            drawCircle(ring, radius = 5.dp.toPx(), center = p)
            drawCircle(if (idle) idleInk else emphases[s], radius = 3.dp.toPx(), center = p)
          }
          val words = labels.getOrNull(at)
          if (!words.isNullOrEmpty()) {
            val measured = measurer.measure(words, labelStyle, maxLines = 1)
            val lx = chartLabelOffset(cx.toDouble(), measured.size.width.toDouble(), w.toDouble()).toFloat()
            drawText(measured, topLeft = Offset(lx, -4.dp.toPx() - measured.size.height))
          }
        }
      },
  )
}
