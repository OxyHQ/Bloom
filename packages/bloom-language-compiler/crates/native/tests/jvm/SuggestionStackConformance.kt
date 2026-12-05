// The deck's motion numbers on Kotlin (runtime/android/so/oxy/bloom/ui/SuggestionStackMotion.kt) against Bloom's
// `src/suggestion-stack/motion.ts` (the expected values are what that file returns for the same arguments). Run by
// scripts/suggestion-stack-conformance.sh.
import so.oxy.bloom.ui.coveredTop
import so.oxy.bloom.ui.deckPhase
import so.oxy.bloom.ui.detailAt
import so.oxy.bloom.ui.flingIsFree
import so.oxy.bloom.ui.smoothstep
import so.oxy.bloom.ui.snapTarget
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
  // The cover and the detail of a card: one ramp, so their alphas add up to one and the crossfade is short. These (and the release below)
  // are the Kotlin runtime's own: React Native has no counterpart in motion.ts (its scroll view snaps with `snapToOffsets`).
  for ((x, want) in listOf(-1f to 0f, 0f to 0f, 0.5f to 0.5f, 1f to 1f, 2f to 1f, 0.25f to 0.15625f)) same("smoothstep($x)", smoothstep(x), want)
  for ((t, want) in listOf(0f to 0f, 0.1f to 0f, 0.22f to 0f, 0.35f to 0.5f, 0.48f to 1f, 0.9f to 1f, 1f to 1f)) same("detailAt($t)", detailAt(t), want)
  var last = 0f
  var t = 0f
  while (t <= 1f) {
    total++
    val d = detailAt(t)
    if (d < last - 0.00001f || d < 0f || d > 1f) {
      failed++
      println("suggestion-stack-conformance: detailAt($t) = $d is not a monotone ramp from 0 to 1")
    }
    last = d
    t += 0.01f
  }
  // index, t, cover, gap, plateOffset -> how much of the card's top the card in front still covers (dp)
  for ((c, want) in listOf(
    listOf(0f, 0f, 72f, 16f, 6f) to 0f,        // the first card has nothing in front of it
    listOf(0f, 0.5f, 72f, 16f, 6f) to 0f,
    listOf(1f, 0f, 72f, 16f, 6f) to 66f,       // folded: all but the 6 dp edge that shows
    listOf(2f, 0f, 72f, 16f, 6f) to 66f,
    listOf(3f, 0f, 72f, 16f, 6f) to 72f,       // from the fourth on they sit with the third
    listOf(1f, 0.5f, 72f, 16f, 6f) to 25f,
    listOf(3f, 0.5f, 72f, 16f, 6f) to 28f,
    listOf(1f, 0.81f, 72f, 16f, 6f) to 0f,     // the gap has opened by 0.805
    listOf(1f, 1f, 72f, 16f, 6f) to 0f,
  )) same("coveredTop($c)", coveredTop(c[0].toInt(), c[1], c[2], c[3], c[4]), want)
  // at, velocity (dp/s, positive opens), stop -> where the release rests (0 folded, stop open)
  for ((c, want) in listOf(
    listOf(0f, 0f, 311f) to 0f,                 // not moved
    listOf(95f, 0f, 311f) to 0f,                // slow, short of the middle
    listOf(160f, 0f, 311f) to 311f,             // slow, past the middle
    listOf(155.5f, 0f, 311f) to 311f,           // exactly the middle opens
    listOf(155f, 0f, 311f) to 0f,
    listOf(20f, 400f, 311f) to 311f,            // a flick up opens from anywhere
    listOf(300f, -400f, 311f) to 0f,            // a flick down folds from anywhere
    listOf(100f, 119f, 311f) to 0f,             // under the flick speed it is the position (plus 150 ms of velocity)
    listOf(140f, 119f, 311f) to 311f,           // ... which a little velocity can carry over the middle
    listOf(180f, -119f, 311f) to 311f,
    listOf(160f, -119f, 311f) to 0f,
    listOf(200f, 0f, 0f) to 0f,                 // nothing to open
  )) same("snapTarget($c)", snapTarget(c[0], c[1], c[2]), want)
  // at, landing, stop -> whether the page's own fling runs (only inside the open deck)
  for ((c, want) in listOf(
    listOf(400f, 700f, 311f) to true,
    listOf(311f, 311f, 311f) to true,
    listOf(400f, 200f, 311f) to false,          // carries into the opening: the magnet takes it
    listOf(300f, 700f, 311f) to false,          // starts inside the opening
    listOf(0f, 900f, 311f) to false,
  )) {
    total++
    val got = flingIsFree(c[0], c[1], c[2])
    if (got != want) {
      failed++
      println("suggestion-stack-conformance: flingIsFree($c): got $got, want $want")
    }
  }
  if (failed > 0) {
    println("suggestion-stack-conformance: $failed of $total checks differ")
    kotlin.system.exitProcess(1)
  }
  println("suggestion-stack-conformance: $total checks match motion.ts (the deck's ramps and release rules: the Kotlin runtime's own)")
}
