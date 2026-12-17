// `ActivityHeatmap(days)` on Android, as the DOM's `activity-heatmap.ts` draws it: a contribution graph of weeks.
//
// ```swift
// ActivityHeatmap(activity).days(119).endDate("2026-12-06").cellSize("11").spacing("3")
// ```
//
// - **A grid of weeks.** Columns of weeks by seven weekday rows of rounded squares (a quarter of the cell, 2 at least), each coloured
//   by its day's count: a positive count takes `colorScale[number of `levels` it meets]` (clamped), a day with none `emptyTint`. The
//   defaults are the thresholds 3, 6 and 10 (1-2, 3-5, 6-9, 10+) over four opacity steps of the primary colour (0.32, 0.52, 0.75, 1) on
//   the muted fill. The first column starts on the week's first day (`weekStart`: 0 Sunday, 1 Monday), so the leading week is partial;
//   the days after `endDate` are blank cells.
// - **UTC, and never the clock.** Every date is read and counted in UTC, and the grid ends on `endDate` (`YYYY-MM-DD`), else on the
//   latest day of the data: the graph never reads the system clock, so a page that wants today passes it.
// - **Its natural size.** The graph is exactly the grid's width (`columns * cellSize + gaps`, plus the weekday column when there is
//   one), at the start of its parent's cross axis: it neither stretches nor shrinks. A month's short name (10, the faint ink) labels the
//   first column of that month, in the locale, in a 16 row over the grid (`labels` gives words of your own, with weekday names for a
//   26 column of them to the left).
// - **Pressing.** With `onPressDay` each populated cell is a button named "date: count".
//
// The arithmetic (`heatmapGrid`) has no Compose in it, so a JVM program holds it to the DOM's (`tests/jvm/ActivityHeatmapConformance.kt`).
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private const val DEFAULT_DAYS = 364L
private val DEFAULT_LEVELS: List<Double> = listOf(3.0, 6.0, 10.0)
/** Four steps for three thresholds: a level is the number of thresholds a count meets, so `N` thresholds address `N + 1` colours. */
private val DEFAULT_ALPHAS = listOf(0.32f, 0.52f, 0.75f, 1f)
private val MONTH_ROW_HEIGHT = 16.dp
private val WEEKDAY_COLUMN = 26.dp
private val AXIS_TYPE = TextStyle(fontSize = 10.sp)

/** The locale's short month names, January first. */
private fun monthNames(locale: java.util.Locale): List<String> =
  (1..12).map { java.time.Month.of(it).getDisplayName(java.time.format.TextStyle.SHORT, locale) }

@Composable @androidx.compose.ui.UiComposable
fun ActivityHeatmap(
  data: List<ActivityHeatmapDay>?,
  days: Number = DEFAULT_DAYS,
  endDate: String? = null,
  levels: List<Number>? = null,
  emptyTint: Color? = null,
  cellSize: Dp = 12.dp,
  spacing: Dp = 3.dp,
  weekStart: Number = 0,
  labels: ActivityHeatmapLabels? = null,
  onPressDay: ((ActivityHeatmapDay) -> Unit)? = null,
  colorScale: List<Color>? = null,
  modifier: Modifier = Modifier,
) {
  val primary = Colors.primary
  val colours = colorScale ?: DEFAULT_ALPHAS.map { primary.copy(alpha = primary.alpha * it) }
  val none = emptyTint ?: Colors.mutedFill
  val faint = Colors.textTertiary
  val first = if (weekStart.toInt() == 1) 1 else 0
  val thresholds = levels?.map { it.toDouble() } ?: DEFAULT_LEVELS
  val grid = remember(data, days, endDate, thresholds, first, colours.size) {
    heatmapGrid(data.orEmpty(), days.toLong(), endDate, thresholds, first, colours.size)
  }
  // No day to end on: nothing drawn, as the DOM's empty element.
  if (grid == null) {
    Box(modifier.wrapContentWidth(Alignment.Start))
    return
  }
  val locale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0]
  val names = labels?.months ?: remember(locale) { monthNames(locale) }
  val weekdays = labels?.weekdays
  val gutter = if (weekdays != null) WEEKDAY_COLUMN + spacing else 0.dp
  val count = grid.columns.size
  val gridWidth = cellSize * count + spacing * maxOf(0, count - 1)
  val radius = maxOf(2.dp, (cellSize.value * 0.25f).let { Math.round(it).toFloat() }.dp)
  val shape = RoundedCornerShape(radius)
  Column(modifier.wrapContentWidth(Alignment.Start).width(gutter + gridWidth)) {
    // The month row: each month's name over the first column of it, from that column's leading edge (it may run past the grid's end).
    val starts = buildList {
      var last = -1
      grid.months.forEachIndexed { c, month -> if (month != last) { last = month; add(c to month) } }
    }
    Layout(
      content = { for ((_, month) in starts) Text(names.getOrElse(month) { "" }, font = AXIS_TYPE, foreground = faint, lines = 1) },
      modifier = Modifier.padding(start = gutter).width(gridWidth).height(MONTH_ROW_HEIGHT),
    ) { measurables, _ ->
      val step = (cellSize + spacing).roundToPx()
      val placeables = measurables.map { it.measure(Constraints()) }
      // Its own size, the grid's width by the row's height, whatever it is asked (a scroll or an intrinsic query may not bound it).
      layout(gridWidth.roundToPx(), MONTH_ROW_HEIGHT.roundToPx()) {
        placeables.forEachIndexed { i, p -> p.placeRelative(starts[i].first * step, 0) }
      }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(spacing)) {
      if (weekdays != null) {
        Column(Modifier.width(WEEKDAY_COLUMN), verticalArrangement = Arrangement.spacedBy(spacing)) {
          for (r in 0 until 7) {
            Box(Modifier.height(cellSize), contentAlignment = Alignment.CenterStart) {
              Text(weekdays.getOrElse((first + r) % 7) { "" }, font = AXIS_TYPE, foreground = faint, lines = 1)
            }
          }
        }
      }
      for (column in grid.columns) {
        Column(verticalArrangement = Arrangement.spacedBy(spacing)) {
          for (cell in column) {
            val fill = when {
              cell.blank -> Color.Transparent
              cell.count <= 0 -> none
              else -> colours.getOrElse(cell.level) { none }
            }
            var box = Modifier.size(cellSize).clip(shape).background(fill)
            if (!cell.blank && onPressDay != null) {
              val day = ActivityHeatmapDay(cell.date, cell.count)
              val name = "${cell.date}: ${cell.count}"
              box = box.semantics { contentDescription = name }.clickable(role = Role.Button) { onPressDay(day) }
            }
            Box(box)
          }
        }
      }
    }
  }
}
