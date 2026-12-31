// `Text(…).contentTransition(.numeric, value)` on Android, as the web's `content-transition.ts` and SwiftUI's
// `.contentTransition(.numericText(value:))` play it: when the text changes, each character that changed rolls out and its
// successor rolls in (`numeric`, number places aligned from the end, prefixes from the start), or the whole text does (`roll`);
// the characters that did not change stay put. Up when `value` rose (the new characters from below), down when it fell, over the
// motion token `roll` (400 ms, out-expo). The first text is set as it is, and with the system's animations off every change is
// (Compose's animations take the duration scale). Each character is a slot of its own in a row, clipped above and below; TalkBack
// reads the whole text once.
package so.oxy.bloom.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign

/** How a text's change rolls in: the whole text (`roll`), or each character that changed (`numeric`). */
enum class ContentTransition { roll, numeric }

/** The way a change rolls: up when [value] rose from [before], down when it fell, up when either is not a number. */
internal fun rollsUp(before: Any?, value: Any?): Boolean =
  !(before is Number && value is Number && value.toDouble() < before.toDouble())

/** What a rolling text last drew: its text, the value it was drawn at, and which way its last change went. */
private class RollState(var text: String, var value: Any?, var up: Boolean = true)


/** [text] in [style] (the `Text`'s own, its colour and face resolved), each change rolling in as [mode] says. */
@Composable @androidx.compose.ui.UiComposable
internal fun RollingText(
  text: String,
  style: TextStyle,
  mode: ContentTransition,
  value: Any?,
  modifier: Modifier = Modifier,
  // The view's `.animation` timing, its length in milliseconds and its cubic-bezier: the roll plays over it (`rollTiming`), else
  // over `roll`. Numbers, not the standard library's `Animation`, which an app that never names it does not compile.
  duration: Double? = null,
  curve: List<Double>? = null,
) {
  val timing = rollTiming(duration, curve)
  val easing = CubicBezierEasing(timing.x1, timing.y1, timing.x2, timing.y2)
  val state = remember { RollState(text, value) }
  // A change of the text: which way it went, from the value it was last drawn at (the composition that hands it is the one that
  // draws it).
  if (state.text != text) {
    state.up = rollsUp(state.value, value)
    state.text = text
    state.value = value
  }
  val glyphs = remember(text, mode) {
    if (mode == ContentTransition.numeric) text.codePoints().toArray().map { String(Character.toChars(it)) } else listOf(text)
  }
  // A numeric transition splits one aligned line into glyphs. Align the line as a whole.
  val alignment = when (style.textAlign) {
    TextAlign.Center -> Arrangement.Center
    TextAlign.End -> Arrangement.End
    TextAlign.Left -> Arrangement.Absolute.Left
    TextAlign.Right -> Arrangement.Absolute.Right
    else -> Arrangement.Start
  }
  Row(modifier.clearAndSetSemantics { this.text = AnnotatedString(text) }, horizontalArrangement = alignment) {
    var inPrefix = mode == ContentTransition.numeric
    glyphs.forEachIndexed { i, glyph ->
      // Negative keys reserve the leading slots for the prefix so a new place can't take its currency symbol.
      inPrefix = inPrefix && !Character.isDigit(glyph.codePointAt(0))
      key(if (inPrefix) -1 - i else glyphs.size - 1 - i) {
        AnimatedContent(
          targetState = glyph,
          modifier = Modifier.clipToBounds(),
          transitionSpec = {
            val up = state.up
            val spec = tween<androidx.compose.ui.unit.IntOffset>(timing.durationMs, easing = easing)
            val fade = tween<Float>(timing.durationMs, easing = easing)
            (slideInVertically(spec) { h -> if (up) h else -h } + fadeIn(fade)) togetherWith
              (slideOutVertically(spec) { h -> if (up) -h else h } + fadeOut(fade))
          },
          label = "roll",
        ) { shown ->
          BasicText(shown, style = style, maxLines = 1, softWrap = false)
        }
      }
    }
  }
}
