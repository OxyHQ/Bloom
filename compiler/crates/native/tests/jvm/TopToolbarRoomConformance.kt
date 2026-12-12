// What a top toolbar keeps below its band on Kotlin (runtime/android/so/oxy/bloom/ui/TopToolbarRoom.kt): a stacked title's height past
// the row's control and its accessory's row. Run by scripts/top-toolbar-room-conformance.sh.
import so.oxy.bloom.ui.topToolbarReserve

fun main() {
  // control, stacked title, accessory -> reserve, in px (a 2.625 density phone: the 44 dp control is 116 px).
  val cases = listOf(
    listOf(116, 0, 0) to 0, // a plain toolbar: nothing below its band
    listOf(116, 80, 0) to 0, // a title shorter than the row
    listOf(116, 116, 0) to 0, // a title as tall as the row
    listOf(116, 270, 0) to 154, // a conversation's portrait (72) over the name's capsule: 103 dp, 59 dp past the row
    listOf(116, 0, 126) to 126, // a page's tabs under the band
    listOf(116, 270, 126) to 280, // both
    listOf(116, 0, -4) to 0, // an accessory that draws nothing keeps nothing
  )
  var failed = 0
  for ((c, want) in cases) {
    val got = topToolbarReserve(c[0], c[1], c[2])
    if (got != want) {
      failed++
      println("top-toolbar-room-conformance: $c: got $got, want $want")
    }
  }
  if (failed > 0) {
    println("top-toolbar-room-conformance: $failed of ${cases.size} cases differ")
    kotlin.system.exitProcess(1)
  }
  println("top-toolbar-room-conformance: ${cases.size} cases match")
}
