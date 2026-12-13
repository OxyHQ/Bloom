// Bloom's `Grid` node for the kotlin-compose backend (ADR 0003): Bloom's `ResponsiveGrid`
// (`src/grid/ResponsiveGrid.tsx`), equal-width columns chosen from the width the grid is given.
@file:Suppress("EnumEntryName")

package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.dp
import kotlin.math.max
import kotlin.math.min

/** `Grid.flow` (spec `gridFlow`): cells across rows, or down one stack per column. */
enum class GridFlow { rows, columns }

/**
 * `Grid(cells…)`: Bloom's `ResponsiveGrid`. Its cells are `columns` (2) equal columns at most,
 * each at least `minCellWidth` (320) wide, `spacing` (16) apart; one column is the full width.
 * With `fixedColumns` (`.fixedColumns(n)`) it is exactly `n` equal columns across the width,
 * whatever the width and however many cells: a short row leaves its last tracks empty.
 *
 * - `.flow(.rows)` (the default): the cells fill rows left to right, each row as tall as its
 *   tallest cell (`alignItems: stretch`); with `.stretchItems()` and more than one column, each
 *   cell is drawn at its row's height;
 * - `.flow(.columns)`: one stack per column, each taking every `columns`-th cell, top-aligned.
 *
 * React Native measures the grid first (one column until its width is known); Compose has the
 * width when it lays out, so it draws the measured columns at once.
 */
@Composable @androidx.compose.ui.UiComposable
fun Grid(
  columns: Long = 2L,
  fixedColumns: Long = 0L,
  minCellWidth: Dp = 320.dp,
  spacing: Dp = 16.dp,
  flow: GridFlow = GridFlow.rows,
  stretchItems: Boolean = false,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  // On a TV, Back from a cell past the first returns to the first ([RowBack]): the grid's cells are its cards.
  val grid = if (LocalTv.current) androidx.compose.runtime.remember { RowFocus(grid = true) } else null
  if (grid != null) RowBack(grid, null)
  val cells: @Composable () -> Unit =
    if (grid == null) content else { { androidx.compose.runtime.CompositionLocalProvider(LocalRowFocus provides grid, content) } }
  Layout(cells, modifier) { measurables, constraints ->
    val gap = max(0, spacing.roundToPx())
    val width = if (constraints.hasBoundedWidth) constraints.maxWidth else constraints.minWidth
    val count = measurables.size
    val cols = gridColumns(width.toFloat(), count, columns, minCellWidth.toPx(), gap.toFloat(), fixedColumns)
    // The cells' widths as Yoga leaves them: equal columns, the rest of a pixel to the last ones.
    val cell = if (cols == 1) width.toFloat() else (width - gap * (cols - 1)).toFloat() / cols
    val starts = IntArray(cols) { c -> Math.round(c * (cell + gap)) }
    val widths = IntArray(cols) { c -> max(0, Math.round(c * (cell + gap) + cell) - starts[c]) }
    fun fixed(c: Int) = Constraints(minWidth = widths[c], maxWidth = widths[c])
    if (flow == GridFlow.columns) {
      val placeables = measurables.mapIndexed { i, m -> m.measure(fixed(i % cols)) }
      val heights = IntArray(cols)
      val ys = IntArray(count)
      for (i in 0 until count) {
        val c = i % cols
        if (i >= cols) heights[c] += gap
        ys[i] = heights[c]
        heights[c] += placeables[i].height
      }
      val height = constraints.constrainHeight(heights.maxOrNull() ?: 0)
      layout(width, height) {
        for (i in 0 until count) placeables[i].place(starts[i % cols], ys[i])
      }
    } else {
      val rows = (count + cols - 1) / cols
      // `.stretchItems()` over several columns: each cell at least its row's height (the cell's
      // `GridItemStretchContext`), read from the cells' intrinsic heights before they are measured.
      val stretch = stretchItems && cols > 1
      val floors = IntArray(rows)
      if (stretch) {
        for (i in 0 until count) floors[i / cols] = max(floors[i / cols], measurables[i].maxIntrinsicHeight(widths[i % cols]))
      }
      val placeables = measurables.mapIndexed { i, m ->
        val c = fixed(i % cols)
        m.measure(if (stretch) c.copy(minHeight = floors[i / cols]) else c)
      }
      val rowHeights = IntArray(rows) { r -> (r * cols until min(count, (r + 1) * cols)).maxOf { placeables[it].height } }
      val height = constraints.constrainHeight(rowHeights.sum() + gap * max(0, rows - 1))
      layout(width, height) {
        var y = 0
        for (r in 0 until rows) {
          for (i in r * cols until min(count, (r + 1) * cols)) placeables[i].place(starts[i % cols], y)
          y += rowHeights[r] + gap
        }
      }
    }
  }
}
