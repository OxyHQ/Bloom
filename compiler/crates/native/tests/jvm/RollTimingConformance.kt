// A text's roll on Kotlin (runtime/android/so/oxy/bloom/ui/RollTiming.kt, no Compose) read as the web's content-transition.ts reads
// it: the view's `.animation` length and cubic-bezier when it has one with a length, else the motion token `roll` (400 ms,
// cubic-bezier(0.16, 1, 0.3, 1), tokens.generated.ts's `roll`). Run by scripts/roll-timing-conformance.sh.
import so.oxy.bloom.ui.RollTiming
import so.oxy.bloom.ui.rollTiming
import kotlin.system.exitProcess

private var failures = 0

private fun expect(what: String, got: RollTiming, ms: Int, x1: Float, y1: Float, x2: Float, y2: Float) {
  val ok = got.durationMs == ms && got.x1 == x1 && got.y1 == y1 && got.x2 == x2 && got.y2 == y2
  if (!ok) {
    failures++
    println("FAIL $what: ${got.durationMs} ms (${got.x1}, ${got.y1}, ${got.x2}, ${got.y2}), wanted $ms ms ($x1, $y1, $x2, $y2)")
  }
}

fun main() {
  // No `.animation`: the token `roll`, as the web's fallback.
  expect("no animation", rollTiming(null, null), 400, 0.16f, 1f, 0.3f, 1f)
  // `.animation(.fade, value)`: Motion.fade's 160 ms over its in-out-quad.
  expect("a token's timing", rollTiming(160.0, listOf(0.455, 0.03, 0.515, 0.955)), 160, 0.455f, 0.03f, 0.515f, 0.955f)
  // `.animation(Animation.timingCurve(0.2, 0, 0, 1, duration: 250))`: its own length and curve.
  expect("a timing curve", rollTiming(250.0, listOf(0.2, 0.0, 0.0, 1.0)), 250, 0.2f, 0f, 0f, 1f)
  // A timing with no length (the web reads none) rolls over `roll`; a fractional length rounds.
  expect("no length", rollTiming(0.0, listOf(0.2, 0.0, 0.0, 1.0)), 400, 0.16f, 1f, 0.3f, 1f)
  expect("a fractional length", rollTiming(199.6, listOf(0.0, 0.0, 1.0, 1.0)), 200, 0f, 0f, 1f, 1f)
  if (failures > 0) exitProcess(1)
  println("roll-timing-conformance: ok")
}
