// A grid's column count with no Compose (ResponsiveGrid's rule), so the JVM holds it to its cases
// (tests/jvm/GridColumnsConformance.kt).

package so.oxy.bloom.ui

import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/**
 * How many columns a grid of `count` cells takes in `width` (ResponsiveGrid's `columns`): as many
 * cells at least `minCellWidth` wide, `spacing` apart, as fit, at most `maxColumns` and the cell
 * count, at least one. A minimum that is not a positive number is the default (320), a maximum
 * under one is one, and a negative spacing is none.
 */
internal fun gridColumns(width: Float, count: Int, maxColumns: Long, minCellWidth: Float, spacing: Float): Int {
  val minimum = if (minCellWidth.isFinite() && minCellWidth > 0f) minCellWidth else 320f
  val maximum = max(1L, maxColumns).toInt()
  val gap = if (spacing.isFinite()) max(0f, spacing) else 16f
  val w = if (width.isFinite()) max(0f, width) else 0f
  return max(1, min(min(maximum, count), floor((w + gap) / (minimum + gap)).toInt()))
}
