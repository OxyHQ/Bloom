// `ActivityHeatmap`'s grid on Android with no UI in it (`ActivityHeatmap.kt` draws it): the arithmetic of the DOM's
// `activity-heatmap.ts`, so a JVM program holds it to the DOM's tests (`tests/jvm/ActivityHeatmapConformance.kt`). Every date is
// read and counted in UTC, as epoch days, and the system clock is never read.
package so.oxy.bloom.ui

/** A day of the graph: `YYYY-MM-DD` (read in UTC) and its count. */
class ActivityHeatmapDay(val date: String, count: Number) {
  /** The day's count, whatever number type the app's struct holds it in. */
  val count: Long = count.toLong()

  override fun equals(other: Any?): Boolean = other is ActivityHeatmapDay && other.date == date && other.count == count
  override fun hashCode(): Int = date.hashCode() * 31 + count.hashCode()
  override fun toString(): String = "ActivityHeatmapDay($date, $count)"
}

/** Words of the app's own for the graph's axes: twelve short month names (January first), seven weekday names (Sunday first). */
class ActivityHeatmapLabels(val months: List<String>? = null, val weekdays: List<String>? = null)

private const val DAY_MS = 86_400_000L
private val DATE_KEY = Regex("^(\\d{4})-(\\d{2})-(\\d{2})")

/** A cell of the grid: its day (`YYYY-MM-DD`), its count and its level, or blank (a day after the end). */
class HeatmapCell(val date: String, val count: Long, val level: Int, val blank: Boolean)

/** The grid: its columns of seven cells, oldest first, and the month (0-11) each column starts in. */
class HeatmapGrid(val columns: List<List<HeatmapCell>>, val months: List<Int>)

private fun parseKey(key: String): Long? {
  val match = DATE_KEY.find(key) ?: return null
  val (y, m, d) = match.destructured
  return java.time.LocalDate.of(y.toInt(), m.toInt(), d.toInt()).toEpochDay() * DAY_MS
}

private fun epochDay(ts: Long): java.time.LocalDate = java.time.LocalDate.ofEpochDay(Math.floorDiv(ts, DAY_MS))

private fun formatKey(ts: Long): String = epochDay(ts).toString()

/** The thresholds `count` meets: its index in the colour scale. */
fun heatmapLevel(count: Long, levels: List<Double>): Int {
  if (count <= 0) return 0
  var level = 0
  for (threshold in levels) {
    if (count >= threshold) level += 1 else break
  }
  return level
}

/**
 * The grid the DOM draws for [data]: ending on [endDate] (else the latest day of the data; none at all is no grid), [days] days back,
 * the first column starting on [weekStart] (0 Sunday, 1 Monday); each cell's level among the sorted [levels], clamped to [steps] - 1.
 */
fun heatmapGrid(data: List<ActivityHeatmapDay>, days: Long, endDate: String?, levels: List<Double>, weekStart: Int, steps: Int): HeatmapGrid? {
  val counts = HashMap<String, Long>()
  var latest: Long? = null
  for (entry in data) {
    val ts = parseKey(entry.date) ?: continue
    val key = formatKey(ts)
    counts[key] = (counts[key] ?: 0L) + entry.count
    if (latest == null || ts > latest) latest = ts
  }
  val end = endDate?.let(::parseKey) ?: latest ?: return null
  val total = maxOf(1L, days)
  val rawStart = end - (total - 1) * DAY_MS
  // 0 Sunday … 6 Saturday, as the DOM's `getUTCDay`.
  val weekday = epochDay(rawStart).dayOfWeek.value % 7
  val back = (weekday - weekStart + 7) % 7
  val start = rawStart - back * DAY_MS
  val columnCount = Math.ceil(((end - start) / DAY_MS + 1) / 7.0).toInt()
  val sorted = levels.sorted()
  val columns = (0 until columnCount).map { c ->
    (0 until 7).map { r ->
      val ts = start + (c * 7L + r) * DAY_MS
      if (ts > end) HeatmapCell("", 0, 0, blank = true)
      else {
        val key = formatKey(ts)
        val count = counts[key] ?: 0L
        HeatmapCell(key, count, minOf(heatmapLevel(count, sorted), steps - 1), blank = false)
      }
    }
  }
  val months = (0 until columnCount).map { c -> epochDay(start + c * 7L * DAY_MS).monthValue - 1 }
  return HeatmapGrid(columns, months)
}

