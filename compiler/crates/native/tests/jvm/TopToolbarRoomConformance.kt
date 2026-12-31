// What a top toolbar keeps below its band on Kotlin (runtime/android/so/oxy/bloom/ui/TopToolbarRoom.kt): a stacked title's height past
// the row's control and its accessory's row. Run by scripts/top-toolbar-room-conformance.sh.
import so.oxy.bloom.ui.topToolbarReserve
import so.oxy.bloom.ui.ToolbarTitleRoom

fun main() {
  // control, stacked title, accessory -> reserve, in px (a 2.625 density phone: the 44 dp control is 116 px).
  val cases = listOf(
    listOf(116, 0, 0) to 0, // a plain toolbar: nothing below its band
    listOf(116, 80, 0) to 0, // a title shorter than the row
    listOf(116, 116, 0) to 0, // a title as tall as the row
    listOf(116, 270, 0) to 154, // a conversation's portrait (72) over the name's capsule: 103 dp, 59 dp past the row
    listOf(116, 0, 126) to 126, // a page's tabs under the band
    listOf(116, 270, 126) to 280, // both
    listOf(126, 270, 126) to 270, // the adaptive 48dp row, same portrait and tabs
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
  // The centred title always fits between the controls and their gaps, including a two-disc
  // group opposite one back button, narrow windows, and the reversed arrangement in RTL.
  for (row in listOf(280, 320, 360, 390, 412, 768)) {
    for (start in listOf(12, 68, 116, 172)) for (end in listOf(12, 68, 116, 172)) {
      val room = ToolbarTitleRoom(row, start, end)
      check(room.width == maxOf(0, row - start - end))
      for (title in 0..room.width) {
        val x = room.position(title)
        check(x >= start && x + title <= maxOf(start, row - end))
        if (2 * maxOf(start, end) + title <= row) check(x == (row - title) / 2)
      }
    }
  }
  if (failed > 0) {
    println("top-toolbar-room-conformance: $failed of ${cases.size} cases differ")
    kotlin.system.exitProcess(1)
  }
  println("top-toolbar-room-conformance: ${cases.size} cases match")
}
