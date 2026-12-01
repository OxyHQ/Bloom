// The date picker's chip on Kotlin (runtime/android/so/oxy/bloom/ui/DateChip.kt) against the cases
// the TypeScript tests hold src/date-picker/calendar-grid.ts to (src/__tests__/__fixtures__/
// date-chip-cases.txt, read by src/__tests__/DatePicker.test.tsx). Run by scripts/date-chip-conformance.sh.
import java.io.File
import java.time.LocalDate
import so.oxy.bloom.ui.ChipOrder
import so.oxy.bloom.ui.chipOrderOf
import so.oxy.bloom.ui.formatChipDate
import so.oxy.bloom.ui.maskChipDraft
import so.oxy.bloom.ui.parseChipDate

fun main(args: Array<String>) {
  val rows =
    File(args[0]).readLines().filter { it.isNotEmpty() && !it.startsWith("#") }.map { it.split('\t') }
  var failed = 0
  fun check(row: List<String>, got: String, want: String) {
    if (got == want) return
    failed++
    println("date-chip-conformance: ${row.joinToString(" | ")}: got \"$got\", TypeScript says \"$want\"")
  }
  for (row in rows) {
    fun col(i: Int) = row.getOrElse(i) { "" }
    when (col(0)) {
      "probe" -> check(row, chipOrderOf(col(1).takeIf { it != "-none-" }).name, col(2))
      "format" -> check(row, formatChipDate(LocalDate.parse(col(2)), ChipOrder.valueOf(col(1))), col(3))
      "parse" -> check(row, parseChipDate(col(2), ChipOrder.valueOf(col(1)))?.toString() ?: "null", col(3))
      "type" -> {
        val order = ChipOrder.valueOf(col(1))
        check(row, col(2).fold("") { draft, key -> maskChipDraft(draft, draft + key, order) }, col(3))
      }
      "mask" -> check(row, maskChipDraft(col(2), col(3), ChipOrder.valueOf(col(1))), col(4))
      else -> {
        failed++
        println("date-chip-conformance: unknown row ${col(0)}")
      }
    }
  }
  println("date-chip-conformance: ${rows.size - failed} of ${rows.size} cases as TypeScript")
  kotlin.system.exitProcess(if (failed > 0 || rows.size < 30) 1 else 0)
}
