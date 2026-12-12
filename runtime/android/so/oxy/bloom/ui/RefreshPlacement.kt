// Where the pull-to-refresh disc sits, with no Compose, so the JVM holds it to its cases
// (tests/jvm/RefreshPlacementConformance.kt).

package so.oxy.bloom.ui

import kotlin.math.roundToInt

/**
 * The disc's top in px, in its list's box: it comes down from `inset`, the line under the screen's top room (the status bar and
 * the floating top toolbar, [ChromeInsets.top], the room the list keeps its first row clear of), by the pull, so at rest it is
 * as far below the toolbar as Android's `progressViewOffset` puts it below the list's top.
 */
internal fun refreshDiscTop(inset: Float, pull: Float, disc: Float): Int = (inset + pull - disc).roundToInt()

/** Of a disc whose top is at `top`, the px above `inset`: clipped, so the disc is never drawn under the top toolbar's glass. */
internal fun refreshDiscHidden(inset: Float, top: Int, disc: Float): Float = (inset - top).coerceIn(0f, disc)

/**
 * What an app's own indicator is told (`onPull`): how far `pull` is to `rest`, 0 to 1; held at 1 once let go past it (`requested`, waiting
 * for the app's `refreshing`), and 0 while refreshing (the app draws that itself).
 */
internal fun refreshPullProgress(pull: Float, rest: Float, requested: Boolean, spinning: Boolean): Double = when {
  spinning -> 0.0
  requested -> 1.0
  rest <= 0f -> 0.0
  else -> (pull / rest).coerceIn(0f, 1f).toDouble()
}

/** Whether a pull from `from` to `to` crosses `rest` going down (the moment its haptic ticks). */
internal fun refreshPullCrosses(from: Float, to: Float, rest: Float): Boolean = from < rest && to >= rest

// ---- A mark as a pull to refresh's indicator (`SVGIcon`'s `.trace`, `.traceLoop`): the web's `traceFrame` (svg-icon.ts), the same numbers. ----

/** The track's ink: the foreground at this opacity. */
internal const val TRACK_ALPHA = 0.28f
/** How much of the pull the mark takes to give way to its track; the dash's length as a share of the stroke's. */
internal const val TRACE_FADE = 0.2f
internal const val TRACE_DASH = 0.16f
/** How far the mark comes down at the threshold (a share of its height), and how much it grows. */
internal const val TRACE_DROP = 0f
internal const val TRACE_GROW = 0.25f
internal const val TRACE_LEG_MS = 1000L
internal const val TRACE_RETURN_MS = 300L
internal const val TRACE_DRAW_MS = 450L
internal const val TRACE_HALO_MS = 900L
internal const val TRACE_HALO_FADE_MS = 400L
/** The stroke's width without `.traceStroke`'s, and the halo's outside the mark, as shares of the view box's height. */
internal const val TRACE_WEIGHT = 1f / 18f
internal const val TRACE_HALO = 1f / 22f

/** Where a traced mark stands: at rest, pulled, refreshing since `at` (ms) from a pull of `from`, or done since `at`. */
internal sealed class TraceState {
  object Rest : TraceState()
  data class Pull(val progress: Float) : TraceState()
  data class Loop(val at: Long, val from: Float) : TraceState()
  data class Done(val at: Long) : TraceState()
}

/** One frame: the mark's and the track's opacity, the dash along the stroke (none when `dashTo <= dashFrom`), its move and the halo. */
internal data class TraceFrame(
  val mark: Float,
  val track: Float,
  val dashFrom: Float,
  val dashTo: Float,
  val drop: Float,
  val scale: Float,
  val halo: Float,
) {
  val dashed get() = dashTo - dashFrom > 1e-6f
}

private val TRACE_REST = TraceFrame(1f, 0f, 0f, 0f, 0f, 1f, 0f)
private fun unit(x: Float) = x.coerceIn(0f, 1f)
private fun easeInOut(x: Float) = if (x < 0.5f) 2 * x * x else 1 - (-2 * x + 2) * (-2 * x + 2) / 2
private fun easeOut(x: Float) = 1 - (1 - x) * (1 - x) * (1 - x)

private fun dashAt(frame: TraceFrame, c: Float): TraceFrame {
  val a = maxOf(0f, c - TRACE_DASH / 2)
  val b = minOf(1f, c + TRACE_DASH / 2)
  return if (b - a > 1e-6f) frame.copy(dashFrom = a, dashTo = b) else frame.copy(dashFrom = 0f, dashTo = 0f)
}

/** The frame a traced mark draws at `now` (ms) in `state`; `still` with animations off. */
internal fun traceFrame(state: TraceState, now: Long, still: Boolean = false): TraceFrame = when (state) {
  is TraceState.Rest -> TRACE_REST
  is TraceState.Pull -> {
    val p = unit(state.progress)
    val fade = unit(p / TRACE_FADE)
    if (still) {
      TRACE_REST.copy(mark = 1 - (1 - TRACK_ALPHA) * fade)
    } else {
      val run = unit((p - TRACE_FADE) / (1 - TRACE_FADE))
      val base = TraceFrame(1 - fade, fade, 0f, 0f, TRACE_DROP * p, 1 + TRACE_GROW * p, 0f)
      if (run > 0f) dashAt(base, -TRACE_DASH / 2 + run * (1 + TRACE_DASH)) else base
    }
  }
  is TraceState.Loop -> {
    if (still) {
      TRACE_REST.copy(mark = TRACK_ALPHA)
    } else {
      val t = maxOf(0L, now - state.at)
      val p = unit(state.from) * (1 - easeOut(unit(t.toFloat() / TRACE_RETURN_MS)))
      val leg = t / TRACE_LEG_MS
      val u = easeInOut((t % TRACE_LEG_MS).toFloat() / TRACE_LEG_MS)
      val span = 1 + TRACE_DASH
      val c = if (leg % 2 == 0L) 1 + TRACE_DASH / 2 - u * span else -TRACE_DASH / 2 + u * span
      dashAt(TraceFrame(0f, 1f, 0f, 0f, TRACE_DROP * p, 1 + TRACE_GROW * p, 0f), c)
    }
  }
  is TraceState.Done -> {
    val t = maxOf(0L, now - state.at).toFloat()
    if (still) {
      TRACE_REST.copy(halo = 1 - unit((t - TRACE_HALO_MS) / TRACE_HALO_FADE_MS))
    } else if (t < TRACE_DRAW_MS) {
      TraceFrame(0f, 1f, 0f, easeOut(t / TRACE_DRAW_MS), 0f, 1f, 0f)
    } else {
      val pop = unit((t - TRACE_DRAW_MS) / 120f)
      val settle = unit((t - TRACE_DRAW_MS - 120f) / 300f)
      val halo = 1 - unit((t - TRACE_DRAW_MS - TRACE_HALO_MS) / TRACE_HALO_FADE_MS)
      TraceFrame(pop, 1 - pop, 0f, if (pop < 1f) 1f else 0f, 0f, 1 + 0.08f * pop * (1 - settle), halo)
    }
  }
}

/** Whether `state`'s frames still change with time (the refresh's loop, the end's draw and halo). */
internal fun traceMoving(state: TraceState, now: Long, still: Boolean = false): Boolean = when (state) {
  is TraceState.Loop -> !still
  is TraceState.Done -> now - state.at < (if (still) 0L else TRACE_DRAW_MS) + TRACE_HALO_MS + TRACE_HALO_FADE_MS
  else -> false
}

/**
 * How far a screen's top toolbar stretches, in px, for a pull of `pull` px whose threshold is `rest` px (a pull the toolbar's own view draws): a
 * rubber band, quick at first and slower and slower towards three quarters of the threshold (48 of 64 dp), as the web's `pullStretch`.
 */
internal fun refreshPullStretch(pull: Float, rest: Float): Float =
  if (pull <= 0f || rest <= 0f) 0f else rest * 0.75f * (1f - kotlin.math.exp(-pull / rest))
