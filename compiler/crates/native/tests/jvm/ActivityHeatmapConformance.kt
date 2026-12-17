// ActivityHeatmap's grid on Kotlin (runtime/android/so/oxy/bloom/ui/ActivityHeatmapGrid.kt) on the JVM, held to the DOM's tests
// (runtime/web/src/__tests__/activity-heatmap.test.ts): the weeks it draws in UTC, ending on `endDate`, each day's level among the
// thresholds its count meets, the blank days after the end and the month each column starts in.
import so.oxy.bloom.ui.ActivityHeatmapDay
import so.oxy.bloom.ui.HeatmapGrid
import so.oxy.bloom.ui.heatmapGrid

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("activity heatmap: $what is $got, expected $want")
  }
}

private val defaults = listOf(3.0, 6.0, 10.0)

private fun HeatmapGrid.cell(date: String) = columns.flatten().first { it.date == date }

private fun HeatmapGrid.filled() = columns.flatten().count { !it.blank }

fun main() {
  // 2026-12-06 is a Sunday: 119 days back starts on a Monday (2026-08-10), the grid on the Sunday before it: 18 columns.
  val card = heatmapGrid(emptyList(), 119, "2026-12-06", defaults, 0, 4)!!
  check("119 days ending on a Sunday", card.columns.size, 18)
  check("the first cell is the Sunday before the first day", card.columns[0][0].date, "2026-08-09")
  check("the end, a Sunday, opens the last column", card.columns.last()[0].date, "2026-12-06")
  check("the days after the end are blank", card.columns.last().drop(1).all { it.blank }, true)

  // A day with a count takes the step of the thresholds it meets; none takes the empty fill (level 0, count 0).
  val steps = heatmapGrid(
    listOf(
      ActivityHeatmapDay("2026-12-06", 1),
      ActivityHeatmapDay("2026-12-05", 3),
      ActivityHeatmapDay("2026-12-04", 6),
      ActivityHeatmapDay("2026-12-03", 10),
      ActivityHeatmapDay("2026-12-02", 0),
      // Two entries of one day add up; a time after the date is the same day.
      ActivityHeatmapDay("2026-12-01T23:00:00Z", 2),
      ActivityHeatmapDay("2026-12-01", 2),
    ),
    364, "2026-12-06", defaults, 0, 4,
  )!!
  check("1 is the first step", steps.cell("2026-12-06").level, 0)
  check("3 is the second", steps.cell("2026-12-05").level, 1)
  check("6 is the third", steps.cell("2026-12-04").level, 2)
  check("10 is the fourth", steps.cell("2026-12-03").level, 3)
  check("none has no count", steps.cell("2026-12-02").count, 0L)
  check("one day's entries add up", steps.cell("2026-12-01").count to steps.cell("2026-12-01").level, 4L to 1)

  // No end given: the latest day of the data, never the clock; the days after it are blank.
  val latest = heatmapGrid(listOf(ActivityHeatmapDay("2020-02-29", 4)), 7, null, defaults, 0, 4)!!
  check("the grid ends on the latest day", latest.columns.flatten().last { !it.blank }.date, "2020-02-29")
  check("a leap day's level", latest.cell("2020-02-29").level, 1)
  check("no data and no end is no grid", heatmapGrid(emptyList(), 7, null, defaults, 0, 4), null)

  // Monday first moves the grid's first column: ten days ending on Sunday the 6th start on Friday the 27th.
  val sunday = heatmapGrid(emptyList(), 10, "2026-12-06", defaults, 0, 4)!!
  val monday = heatmapGrid(emptyList(), 10, "2026-12-06", defaults, 1, 4)!!
  check("a Sunday-first grid's weeks", sunday.columns.size, 3)
  check("a Monday-first grid's weeks", monday.columns.size, 2)
  check("a Sunday-first grid's days up to the end", sunday.filled(), 15)
  check("a Monday-first grid's days up to the end", monday.filled(), 14)

  // A month starts the column it begins in: 60 days to Sunday 2026-12-06 are October's weeks, November's and a last one of December.
  val months = heatmapGrid(emptyList(), 60, "2026-12-06", defaults, 0, 4)!!
  check("each column's month", months.months.distinct(), listOf(9, 10, 11))
  check("the last column starts in December", months.months.last(), 11)

  // Thresholds of its own over two colours: 2 meets [2], and a level past the scale is clamped to its last colour.
  val own = heatmapGrid(listOf(ActivityHeatmapDay("2026-12-06", 2)), 364, "2026-12-06", listOf(2.0), 0, 2)!!
  check("a threshold of its own", own.cell("2026-12-06").level, 1)
  val clamped = heatmapGrid(listOf(ActivityHeatmapDay("2026-12-06", 50)), 364, "2026-12-06", defaults, 0, 2)!!
  check("a level past the scale is its last colour", clamped.cell("2026-12-06").level, 1)

  println("activity heatmap (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
