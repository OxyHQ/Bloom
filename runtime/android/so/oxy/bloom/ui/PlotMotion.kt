// A plot's motion and scrub in Compose, over `PlotGeometry.kt`'s plain core, as the web's `plot-motion.ts` plays them: shared by
// `ChartPlot` and `Sparkline`.
//
// - `rememberPlotMotion(series, curved)`: the plot's data handed to its `PlotMotionCore` as it composes (so the first frame of its
//   first data already reveals none of it), and the frames of a draw-in or a morph from Compose's frame clock. A draw reads the
//   motion (`PlotMotion.read()`): each frame redraws the plot, and nothing recomposes.
// - `Modifier.plotScrub(…)`: the pointer over a plot (a mouse as it passes; a finger while it is down and drawn sideways, a
//   vertical drag left to the page's scroll), a haptic tick on each category a finger passes (the material's
//   `rememberScrubTick`), the keys of a focused plot (← → Home End Page Up Page Down, Escape) and, to TalkBack, a slider over the
//   categories whose value is the chosen one's words; a finger lifted, the pointer gone, Escape or the focus leaving choose none,
//   so the plot returns to its latest value.
package so.oxy.bloom.ui

import android.animation.ValueAnimator
import androidx.compose.foundation.focusable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.IntSize
import kotlin.math.abs
import kotlin.math.roundToInt

/** A plot's motion: its core, and the frame its draws are subscribed to. */
class PlotMotion internal constructor(val core: PlotMotionCore) {
  internal val clock = mutableLongStateOf(0L)

  /** The motion as a draw reads it: the draw is redrawn on each frame it plays. */
  fun read(): PlotMotionCore {
    clock.longValue
    return core
  }
}

private fun plotNow(): Double = System.nanoTime() / 1e6

/** The motion of a plot of [series]: drawn in the first time it has data, morphed to new data, neither with animations off. */
@Composable @androidx.compose.ui.UiComposable
fun rememberPlotMotion(series: List<PlotSeries>, curved: Boolean): PlotMotion {
  val motion = remember { PlotMotion(PlotMotionCore(reduced = { !ValueAnimator.areAnimatorsEnabled() })) }
  // The core's own fields, no state: the frame composed now already shows where the motion starts.
  motion.core.set(series, curved, plotNow())
  LaunchedEffect(motion.core.generation) {
    while (motion.core.playing) {
      withFrameNanos { nanos ->
        motion.core.frame(nanos / 1e6)
        motion.clock.longValue = nanos
      }
    }
  }
  return motion
}

/** The web's name of a key that moves a scrub, `null` for any other. */
private fun plotKeyName(key: Key): String? =
  when (key) {
    Key.DirectionLeft -> "ArrowLeft"
    Key.DirectionRight -> "ArrowRight"
    Key.DirectionUp -> "ArrowUp"
    Key.DirectionDown -> "ArrowDown"
    Key.MoveHome -> "Home"
    Key.MoveEnd -> "End"
    Key.PageUp -> "PageUp"
    Key.PageDown -> "PageDown"
    Key.Escape -> "Escape"
    else -> null
  }

/**
 * A plot's scrub: [pick] maps a pointer in the plot's box to a category (`null` outside), [choose] hears each one chosen (and
 * `null`), [current] is the one chosen now, [count] the categories and [valueText] the words of one (TalkBack's value; the last
 * category's at rest).
 */
@Composable @androidx.compose.ui.UiComposable
fun Modifier.plotScrub(
  count: Int,
  current: Int?,
  choose: (Int?) -> Unit,
  pick: (Offset, IntSize) -> Int?,
  valueText: (Int) -> String? = { null },
): Modifier {
  val tick = rememberScrubTick()
  val onChoose by rememberUpdatedState(choose)
  val onPick by rememberUpdatedState(pick)
  val chosen by rememberUpdatedState(current)
  val categories by rememberUpdatedState(count)
  val last = maxOf(0, count - 1)
  val words = valueText(current ?: last)
  return this
    .pointerInput(Unit) {
      val slop = viewConfiguration.touchSlop
      awaitPointerEventScope {
        // A finger's scrub: where it went down, and whether it is drawn across (true), up or down (false) or not yet known.
        var down: Offset? = null
        var across: Boolean? = null
        while (true) {
          val event = awaitPointerEvent()
          val change = event.changes.firstOrNull() ?: continue
          val p = change.position
          val touch = change.type != PointerType.Mouse
          fun at(): Int? = if (categories == 0) null else onPick(p, size)
          fun set(i: Int?, ticks: Boolean) {
            if (i == chosen) return
            onChoose(i)
            if (ticks && i != null) tick()
          }
          when (event.type) {
            PointerEventType.Press -> {
              if (touch) {
                down = p
                across = null
              }
              set(at(), touch)
            }
            PointerEventType.Move -> {
              if (!touch) {
                set(at(), false)
              } else if (down != null && across != false) {
                val start = down!!
                if (across == null) {
                  val dx = abs(p.x - start.x)
                  val dy = abs(p.y - start.y)
                  if (dy > slop && dy > dx) {
                    // Up or down: the page scrolls, the scrub lets go.
                    across = false
                    set(null, false)
                    continue
                  }
                  if (dx > slop) across = true
                }
                if (across == true) change.consume()
                set(at(), true)
              }
            }
            PointerEventType.Release -> {
              if (touch) {
                down = null
                across = null
                set(null, false)
              }
            }
            PointerEventType.Exit -> set(null, false)
            else -> Unit
          }
        }
      }
    }
    .onFocusChanged { if (!it.isFocused && chosen != null) onChoose(null) }
    .onKeyEvent { event ->
      if (event.type != KeyEventType.KeyDown) return@onKeyEvent false
      val name = plotKeyName(event.key) ?: return@onKeyEvent false
      val step = plotKeyStep(name, chosen, categories) ?: return@onKeyEvent false
      onChoose(step.index)
      true
    }
    .focusable()
    .semantics {
      progressBarRangeInfo = ProgressBarRangeInfo((current ?: last).toFloat(), 0f..last.toFloat(), maxOf(0, count - 2))
      if (words != null) stateDescription = words
      setProgress { v ->
        if (count == 0) return@setProgress false
        onChoose(v.roundToInt().coerceIn(0, last))
        true
      }
    }
}
