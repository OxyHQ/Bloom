// A scrolling tab strip's offset on Kotlin (runtime/android/so/oxy/bloom/ui/TabsReveal.kt) against
// Bloom's Tabs (src/tabs/Tabs.tsx `revealTrigger`): scrollTo(max(0, x + width / 2 - viewport / 2)),
// which React Native's ScrollView also stops at the content's end. Run by
// scripts/tabs-reveal-conformance.sh.
import so.oxy.bloom.ui.tabRevealOffset

fun main() {
  // x, width, viewport, scroll's end -> offset, in px (a 1080 px phone, Mention's profile strip).
  val cases = listOf(
    listOf(16f, 130f, 1080f, 600f) to 0, // the first tab: no scroll
    listOf(392f, 172f, 1080f, 600f) to 0, // a tab left of the centre: clamped at 0
    listOf(624f, 129f, 1080f, 600f) to 149, // a tab right of the centre: centred (688.5 - 540)
    listOf(1500f, 140f, 1080f, 600f) to 600, // the last tab: clamped at the scroll's end
    listOf(624f, 129f, 1080f, 0f) to 0, // a strip that fits its room does not scroll
    listOf(624f, 129f, 1080f, -5f) to 0, // a negative end is none
    listOf(500f, 81f, 1080f, 600f) to 1, // 540.5 - 540 rounds half up, as the scroll's px
  )
  var failed = 0
  for ((c, want) in cases) {
    val got = tabRevealOffset(c[0], c[1], c[2].toInt(), c[3].toInt())
    if (got != want) {
      failed++
      println("tabs-reveal-conformance: $c: got $got, Tabs.tsx scrolls to $want")
    }
  }
  if (failed > 0) {
    println("tabs-reveal-conformance: $failed of ${cases.size} cases differ")
    kotlin.system.exitProcess(1)
  }
  println("tabs-reveal-conformance: ${cases.size} cases match Tabs.tsx")
}
