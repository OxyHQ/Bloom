// The room a top toolbar keeps over the content on Kotlin (runtime/android/so/oxy/bloom/ui/TopToolbarRoom.kt): the band, deeper by a
// stacked title's height past the row's control, as the web measures its toolbar's foot. Run by scripts/top-toolbar-room-conformance.sh.
import so.oxy.bloom.ui.topToolbarRoom

fun main() {
  // band, control, stacked title -> room, in dp (a tab page's band is 58, a pushed screen's 68; the controls are 44).
  val cases = listOf(
    listOf(58f, 44f, 0f) to 58f, // no stacked title: the band
    listOf(58f, 44f, 30f) to 58f, // a title shorter than the row: the band
    listOf(58f, 44f, 44f) to 58f, // a title as tall as the row: the band
    // A conversation's portrait (72) and the name's capsule over its foot (40, risen by an eighth of 72): 103 tall, so the first
    // day label rests 59 lower than under a plain toolbar, under the capsule, not behind it.
    listOf(58f, 44f, 103f) to 117f,
    listOf(68f, 44f, 103f) to 127f, // a pushed screen keeps its deeper band's foot under the title too
  )
  var failed = 0
  for ((c, want) in cases) {
    val got = topToolbarRoom(c[0], c[1], c[2])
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
