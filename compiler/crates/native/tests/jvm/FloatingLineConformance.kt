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
  // A row that is top chrome under the pinned row (`.floatingContentAnchor()`, Home's composer under its tabs, 38 high; the composer 80).
  // (pinned offset, pinned size, anchor offset, anchor size) -> the line's distance below the padding line: max(anchor's foot, the stuck tabs' foot).
  data class Chrome(val pinned: Int?, val pinnedSize: Int, val anchor: Int?, val anchorSize: Int, val want: Int)
  val chrome = listOf(
    Chrome(120, 38, 158, 80, 238), // Home at its top: the tabs under the stories, the pill under the composer, not over it
    Chrome(0, 38, 60, 80, 140), // the tabs stuck, the composer still below them: under the composer
    Chrome(0, 38, -20, 80, 60), // the composer half gone up under the tabs: under its foot, still below the tabs
    Chrome(0, 38, -60, 80, 38), // the composer under the tabs: under the tabs
    Chrome(0, 38, null, 0, 38), // the composer scrolled away: under the tabs, as without it
    Chrome(null, 0, 40, 80, 120), // no pinned row: under the composer
    Chrome(null, 0, -100, 80, 0), // no pinned row, the composer gone: at the toolbar's foot
  )
  for (c in chrome) {
    val got = floatingLineTop(c.pinned, c.pinnedSize, c.anchor, c.anchorSize)
    if (got != c.want) {
      failed++
      println("floating-line-conformance: $c: got $got, the web hangs it at ${c.want}")
    }
    // Never over the composer while its foot is on screen, never over the pinned row.
    if (c.anchor != null && c.anchor + c.anchorSize > 0 && got < c.anchor + c.anchorSize) {
      failed++
      println("floating-line-conformance: $c: $got is over the composer")
    }
  }
  println("floating-line-conformance: ${cases.size + chrome.size - failed} of ${cases.size + chrome.size} as the web")
  if (failed > 0) kotlin.system.exitProcess(1)
}
