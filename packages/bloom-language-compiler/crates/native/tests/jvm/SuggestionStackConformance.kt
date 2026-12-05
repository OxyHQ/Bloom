// The deck's motion numbers on Kotlin (runtime/android/so/oxy/bloom/ui/SuggestionStackMotion.kt) against Bloom's
// `src/suggestion-stack/motion.ts` (the expected values are what that file returns for the same arguments). Run by
// scripts/suggestion-stack-conformance.sh.
import so.oxy.bloom.ui.deckPhase
import so.oxy.bloom.ui.keyboardDeckOffset
import so.oxy.bloom.ui.restingTop
import so.oxy.bloom.ui.stackMotion
import so.oxy.bloom.ui.unfoldAt
import kotlin.math.abs

fun main() {
  var failed = 0
  var total = 0
  fun same(what: String, got: Float, want: Float) {
    total++
    if (abs(got - want) > 0.001f) {
      failed++
      println("suggestion-stack-conformance: $what: got $got, motion.ts returns $want")
    }
  }
  // coverTop, clearance, firstHeight, cover -> unfold, stop
  for ((c, want) in listOf(
    listOf(300f, 100f, 296f, 72f) to (190.4f to 200f),
    listOf(120f, 80f, 200f, 72f) to (40f to 40f),
    listOf(40f, 100f, 296f, 72f) to (1f to 1f),
    listOf(500f, 60f, 150f, 72f) to (66.3f to 440f),
    listOf(500f, 60f, 900f, 72f) to (224f to 440f),
  )) {
    val m = stackMotion(c[0], c[1], c[2], c[3])
    same("stackMotion($c).unfold", m.unfold, want.first)
    same("stackMotion($c).stop", m.stop, want.second)
  }
  // y, unfold, reduced -> progress
  same("unfoldAt(0)", unfoldAt(0f, 100f, false), 0f)
  same("unfoldAt(50)", unfoldAt(50f, 100f, false), 0.5f)
  same("unfoldAt(120)", unfoldAt(120f, 100f, false), 1f)
  same("unfoldAt(50, reduced)", unfoldAt(50f, 100f, true), 1f)
  same("unfoldAt(49, reduced)", unfoldAt(49f, 100f, true), 0f)
  for ((i, want) in listOf(0 to 0f, 1 to 6f, 2 to 12f, 5 to 12f)) same("restingTop($i)", restingTop(i, 6f), want)
  // top, viewport, header, footer, deck, restingInset, keyboardHeight, keyboardProgress, unfolded -> offset (motion.ts's)
  for ((c, want) in listOf(
    listOf(300f, 800f, 100f, 80f, 220f, 34f, 0f, 0f, 0f) to 0f,
    listOf(300f, 800f, 100f, 80f, 220f, 34f, 300f, 1f, 0f) to -150f,
    listOf(300f, 800f, 100f, 80f, 220f, 34f, 300f, 0.5f, 0f) to -150f,
    listOf(300f, 800f, 100f, 80f, 220f, 34f, 300f, 1f, 1f) to 0f,
    listOf(300f, 800f, 100f, 80f, 220f, 34f, 300f, 1f, 0.5f) to -75f,
    listOf(120f, 600f, 90f, 60f, 200f, 0f, 280f, 1f, 0f) to -30f,
    listOf(300f, 0f, 100f, 80f, 220f, 34f, 300f, 1f, 0f) to 0f,
  )) same("keyboardDeckOffset($c)", keyboardDeckOffset(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8]), want)
  // The phases RN's reaction reports (0 at rest, 3 at the stop, 2 once open, 1 between).
  for ((c, want) in listOf(
    listOf(0f, 200f, 0f) to 0, listOf(1f, 200f, 0f) to 0, listOf(5f, 200f, 0.03f) to 1,
    listOf(185f, 200f, 0.97f) to 2, listOf(199f, 200f, 1f) to 3, listOf(150f, 200f, 0.5f) to 1,
  )) {
    total++
    val got = deckPhase(c[0], c[1], c[2])
    if (got != want) {
      failed++
      println("suggestion-stack-conformance: deckPhase($c): got $got, want $want")
    }
  }
  if (failed > 0) {
    println("suggestion-stack-conformance: $failed of $total checks differ")
    kotlin.system.exitProcess(1)
  }
  println("suggestion-stack-conformance: $total checks match motion.ts")
}
