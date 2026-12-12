// How long a text's roll (`Text(…).contentTransition(…)`, `RollingText`) plays and over which curve, as the web's
// `content-transition.ts` reads it: the view's `.animation` timing (its duration and its cubic-bezier) when it has one with a
// length, else the motion token `roll` (400 ms, out-expo). The wait (`.delay`) is not the roll's, as on the web. No Compose here:
// held on the JVM by `tests/jvm/RollTimingConformance.kt`.
package so.oxy.bloom.ui

import kotlin.math.roundToInt

/** A roll's length in milliseconds and its cubic-bezier's control points. */
class RollTiming(val durationMs: Int, val x1: Float, val y1: Float, val x2: Float, val y2: Float)

/** The motion token `roll`: what a text rolls over when its view has no `.animation`. */
val RollToken = RollTiming(400, 0.16f, 1f, 0.3f, 1f)

/** The roll of a view whose `.animation` lasts [duration] ms over [curve] (`[x1, y1, x2, y2]`); `roll` without one with a length. */
fun rollTiming(duration: Double?, curve: List<Double>?): RollTiming {
  if (duration == null || !(duration > 0.0) || duration.isInfinite()) return RollToken
  val c = curve ?: listOf(0.0, 0.0, 1.0, 1.0)
  return RollTiming(
    duration.roundToInt(),
    c.getOrElse(0) { 0.0 }.toFloat(),
    c.getOrElse(1) { 0.0 }.toFloat(),
    c.getOrElse(2) { 1.0 }.toFloat(),
    c.getOrElse(3) { 1.0 }.toFloat(),
  )
}
