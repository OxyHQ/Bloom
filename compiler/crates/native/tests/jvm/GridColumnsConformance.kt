// A grid's column count on Kotlin (runtime/android/so/oxy/bloom/ui/GridColumns.kt) against Bloom's
// ResponsiveGrid (src/grid/ResponsiveGrid.tsx): max(1, min(maxColumns, cells,
// floor((width + gap) / (minItemWidth + gap)))), with its defaults for a minimum that is not a
// positive number (320) and its floor of one column. Run by scripts/grid-columns-conformance.sh.
import so.oxy.bloom.ui.gridColumns

fun main() {
  // width, cells, maxColumns, minCellWidth, gap -> columns, as ResponsiveGrid computes them.
  val cases = listOf(
    listOf(380f, 4f, 2f, 320f, 16f) to 1, // a phone: one column (InsightsSkeleton)
    listOf(656f, 4f, 2f, 320f, 16f) to 2, // exactly two 320 cells and a gap
    listOf(655f, 4f, 2f, 320f, 16f) to 1, // a pixel short of two
    listOf(1400f, 4f, 2f, 320f, 16f) to 2, // capped by maxColumns
    listOf(1400f, 4f, 6f, 320f, 16f) to 4, // capped by the cell count
    listOf(1400f, 1f, 6f, 320f, 16f) to 1,
    listOf(0f, 4f, 2f, 320f, 16f) to 1, // before it is measured: one column
    listOf(500f, 3f, 3f, 32f, 8f) to 3,
    listOf(100f, 3f, 3f, 32f, 8f) to 2, // floor(108 / 40)
    listOf(700f, 4f, 2f, 0f, 16f) to 2, // a minimum that is not positive is 320
    listOf(700f, 0f, 2f, 320f, 16f) to 1, // no cells: one column
    listOf(700f, 4f, 0f, 320f, 16f) to 1, // at least one column
  )
  // `.fixedColumns(n)`: n tracks whatever the width and the cells (a sidebar's three pinned tiles).
  val fixed = listOf(
    listOf(244f, 1f, 2f, 320f, 4f, 3f) to 3, // one cell keeps a third
    listOf(244f, 2f, 2f, 320f, 4f, 3f) to 3,
    listOf(244f, 7f, 2f, 320f, 4f, 3f) to 3,
    listOf(0f, 0f, 2f, 320f, 4f, 3f) to 3,
  )
  var failed = 0
  for ((c, want) in cases) {
    val got = gridColumns(c[0], c[1].toInt(), c[2].toLong(), c[3], c[4])
    if (got != want) {
      failed++
      println("grid-columns-conformance: $c: got $got, ResponsiveGrid draws $want")
    }
  }
  for ((c, want) in fixed) {
    val got = gridColumns(c[0], c[1].toInt(), c[2].toLong(), c[3], c[4], c[5].toLong())
    if (got != want) {
      failed++
      println("grid-columns-conformance: fixed $c: got $got, want $want")
    }
  }
  val total = cases.size + fixed.size
  println("grid-columns-conformance: ${total - failed} of $total as ResponsiveGrid")
  kotlin.system.exitProcess(if (failed > 0) 1 else 0)
}
