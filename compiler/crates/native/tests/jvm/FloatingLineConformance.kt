// Where a list's floating view hangs on Kotlin (runtime/android/so/oxy/bloom/ui/FloatingLine.kt) against the geometry the web's anchor
// positioning gives it (nodes.css: the line at the bottom edge of the list's first pinned row) and iOS's `bloomFloatingLineTop`: never over
// the pinned row, never above the toolbar's foot. Run by scripts/floating-line-conformance.sh.
import so.oxy.bloom.ui.floatingLineTop

fun main() {
  // The pinned row's offset from the padding line (null: no pinned row laid out), its height -> the line's distance below the padding line.
  val cases = listOf(
    Triple(null, 0, 0), // no pinned row: at the toolbar's foot
    Triple(0, 48, 48), // a profile's strip stuck under the toolbar: under it
    Triple(320, 48, 368), // the profile read from its top, the strip under the summary: under the strip, not over it
    Triple(1, 48, 49), // a pixel before it sticks
    Triple(-20, 48, 28), // the next pinned row pushing it off: under what is left of it
    Triple(-48, 48, 0), // pushed off whole: at the toolbar's foot
    Triple(-80, 48, 0), // never above the toolbar's foot
  )
  var failed = 0
  for ((offset, size, want) in cases) {
    val got = floatingLineTop(offset, size)
    if (got != want) {
      failed++
      println("floating-line-conformance: offset $offset, size $size: got $got, the web hangs it at $want")
    }
    // The line is never over the pinned row while the row is on screen.
    if (offset != null && offset + size > 0 && got < offset + size) {
      failed++
      println("floating-line-conformance: offset $offset, size $size: $got is over the pinned row")
    }
  }
  println("floating-line-conformance: ${cases.size - failed} of ${cases.size} as the web")
  if (failed > 0) kotlin.system.exitProcess(1)
}
