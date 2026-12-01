// The date picker's editable chip, as text (src/date-picker/calendar-grid.ts: `chipOrderOf`,
// `formatChipDate`, `parseChipDate`, `maskChipDraft`): no Compose, so the JVM conformance harness
// (tests/jvm/DateChipConformance.kt) holds it to the same cases as the TypeScript tests
// (src/__tests__/__fixtures__/date-chip-cases.txt).
package so.oxy.bloom.ui

import java.time.LocalDate

/**
 * The order of the chip's three fields, as the locale writes a short numeric date: `dmy`
 * (`15/11/2026`, the default), `mdy` (`11/15/2026`, en-US) or `ymd` (`2026/11/15`, ja). The
 * separator is always `/`.
 */
enum class ChipOrder(
  /** Each field's width, in the chip's order. */
  val widths: IntArray,
) {
  dmy(intArrayOf(2, 2, 4)),
  mdy(intArrayOf(2, 2, 4)),
  ymd(intArrayOf(4, 2, 2)),
}

/** The probe date [chipOrderOf] reads: 22 November 2033, each field's digits its own. */
val CHIP_PROBE: LocalDate = LocalDate.of(2033, 11, 22)

/**
 * The field order of [probe], the locale's short numeric date of [CHIP_PROBE] in Latin digits
 * (`22/11/2033`, `11/22/2033`, `2033/11/22`); `dmy` when there is none or it cannot be read.
 */
fun chipOrderOf(probe: String?): ChipOrder {
  if (probe == null) return ChipOrder.dmy
  val day = probe.indexOf("22")
  val month = probe.indexOf("11")
  val year = probe.indexOf("2033")
  if (day < 0 || month < 0 || year < 0) return ChipOrder.dmy
  if (year < month && month < day) return ChipOrder.ymd
  return if (month < day) ChipOrder.mdy else ChipOrder.dmy
}

/** `DD/MM/YYYY` (or [order]'s): the chip's text for [day]. */
fun formatChipDate(day: LocalDate, order: ChipOrder = ChipOrder.dmy): String {
  val d = "%02d".format(java.util.Locale.ROOT, day.dayOfMonth)
  val m = "%02d".format(java.util.Locale.ROOT, day.monthValue)
  val y = day.year.toString()
  return when (order) {
    ChipOrder.dmy -> "$d/$m/$y"
    ChipOrder.mdy -> "$m/$d/$y"
    ChipOrder.ymd -> "$y/$m/$d"
  }
}

/**
 * The chip's text back as a day, or `null` when it is not a real one: three fields in [order],
 * either separated (`/`, `.` or `-`; day and month may be one digit) or as eight bare digits
 * (`15112026`), which is what a phone's number pad, with no `/` key, can type. Feb 30 is rejected.
 */
fun parseChipDate(text: String, order: ChipOrder = ChipOrder.dmy): LocalDate? {
  val trimmed = text.trim()
  val (a, b, c) = order.widths
  val fields: List<String> =
    if (Regex("""^\d{8}$""").matches(trimmed)) {
      listOf(trimmed.substring(0, a), trimmed.substring(a, a + b), trimmed.substring(a + b, a + b + c))
    } else {
      fun field(width: Int) = if (width == 4) """(\d{4})""" else """(\d{1,2})"""
      val match = Regex("^${field(a)}[/.-]${field(b)}[/.-]${field(c)}$").find(trimmed) ?: return null
      match.groupValues.drop(1)
    }
  fun at(name: Char) = fields[order.name.indexOf(name)].toInt()
  return runCatching { LocalDate.of(at('y'), at('m'), at('d')) }.getOrNull()
}

/**
 * The chip's draft after an edit ([previous] to [next]). Typing at the end keeps the chip's shape:
 * a digit past a full field starts the next one behind an inserted `/`, a separator key (`/`, `.`,
 * `-`, `,` or a space) closes a field early as `/`, and nothing is typed past the last field. Any
 * other edit (a deletion, a paste, a change mid-text) is kept as it is, and read on commit.
 */
fun maskChipDraft(previous: String, next: String, order: ChipOrder = ChipOrder.dmy): String {
  if (next.length != previous.length + 1 || !next.startsWith(previous)) return next
  val typed = next.last()
  val fields = previous.split('/')
  val last = fields.last()
  val width = order.widths.getOrElse(fields.size - 1) { 0 }
  if (typed in '0'..'9') {
    if (last.length < width) return next
    return if (fields.size < 3) "$previous/$typed" else previous
  }
  if (typed in "/.-, ") return if (last.isNotEmpty() && fields.size < 3) "$previous/" else previous
  return previous
}
