// CappedChipRow's line fitting on Kotlin (runtime/android/so/oxy/bloom/ui/ChipWrap.kt) against
// `src/chip/wrap-layout.ts`, case for case with its tests (src/__tests__/CappedChipRow.wrap-layout.test.ts)
// and a few more. Run by scripts/chip-wrap-conformance.sh.
import so.oxy.bloom.ui.fitsWithinLines
import so.oxy.bloom.ui.visibleChipCount

fun main() {
  var failed = 0
  fun check(what: String, got: Any, want: Any) {
    if (got != want) {
      failed++
      println("chip-wrap-conformance: $what: got $got, wrap-layout.ts says $want")
    }
  }
  // wrap-layout.test.ts
  check("two pills share a line", fitsWithinLines(listOf(40, 40), 100, 8, 1), true)
  check("a pill that does not fit, one line", fitsWithinLines(listOf(60, 60), 100, 8, 1), false)
  check("a pill that does not fit, two lines", fitsWithinLines(listOf(60, 60), 100, 8, 2), true)
  check("every pill fits", visibleChipCount(listOf(30, 30, 30), 30, 300, 8, 2), 3)
  check("room kept for +N", visibleChipCount(listOf(60, 60, 60, 60), 40, 100, 8, 2), 1)
  check("a pill wider than the row", visibleChipCount(listOf(200), 40, 100, 8, 1), 1)
  check("none beside +N", visibleChipCount(listOf(200, 200), 40, 100, 8, 1), 0)
  // More: an exact fit counts, the gap is between pills only, no pills.
  check("exact fit", fitsWithinLines(listOf(46, 46), 100, 8, 1), true)
  check("a pixel over", fitsWithinLines(listOf(46, 47), 100, 8, 1), false)
  check("no pills", visibleChipCount(emptyList(), 40, 100, 8, 2), 0)
  check("a profile's links", visibleChipCount(listOf(120, 90, 140, 80, 110, 95), 44, 360, 8, 2), 4)
  println("chip-wrap-conformance: ${11 - failed} of 11 as wrap-layout.ts")
  kotlin.system.exitProcess(if (failed > 0) 1 else 0)
}
