// The pull-to-refresh disc's place on Kotlin (runtime/android/so/oxy/bloom/ui/RefreshPlacement.kt): it comes down from the line
// under the screen's top room (the status bar and the floating top toolbar, ChromeInsets.top), never from the list's own top
// under the toolbar, and what of it is above that line is clipped. Run by scripts/refresh-placement-conformance.sh.
import so.oxy.bloom.ui.refreshDiscHidden
import so.oxy.bloom.ui.refreshDiscTop

fun main() {
  // A 2.625 density phone (the Pixel): the status bar 24 dp (63 px), the floating toolbar's band 64 dp (168 px), the disc 40 dp
  // (105 px), its rest 64 dp (168 px) below the line.
  val status = 63f
  val band = 168f
  val disc = 105f
  val rest = 168f
  // inset, pull -> the disc's top in the list's box, and its px clipped above the line.
  val cases = listOf(
    Triple(status + band, rest, 231f + 63f) to 0f, // at rest under the toolbar: 24 dp below its foot, whole
    Triple(status + band, 0f, 126f) to 105f, // not pulled: all of it above the line, clipped
    Triple(status + band, 42f, 168f) to 63f, // pulled a little: out of the toolbar's foot, the rest clipped
    Triple(status + band, disc, 231f) to 0f, // its top on the line: whole
    Triple(status, rest, 126f) to 0f, // no toolbar: under the status bar
    Triple(0f, rest, 63f) to 0f, // a list in a sheet (no chrome): the list's top
    Triple(status + band, rest * 1.6f, 395f) to 0f, // pulled to the most: further down
  )
  var failed = 0
  for ((c, wantHidden) in cases) {
    val (inset, pull, wantTop) = c
    val top = refreshDiscTop(inset, pull, disc)
    val hidden = refreshDiscHidden(inset, top, disc)
    if (top != wantTop.toInt() || hidden != wantHidden) {
      failed++
      println("refresh-placement-conformance: inset $inset, pull $pull: top $top hidden $hidden, want top ${wantTop.toInt()} hidden $wantHidden")
    }
    // Whatever shows of the disc is below the line: never under the toolbar's glass.
    if (top + hidden < inset - 0.5f) {
      failed++
      println("refresh-placement-conformance: inset $inset, pull $pull: drawn from ${top + hidden}, above the toolbar's foot at $inset")
    }
  }
  if (failed > 0) {
    println("refresh-placement-conformance: $failed of ${cases.size} cases differ")
    kotlin.system.exitProcess(1)
  }
  println("refresh-placement-conformance: ${cases.size} cases rest below the top room")
}
