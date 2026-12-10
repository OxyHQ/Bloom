// `.help("Share this post")` on Android, as the DOM's `help.ts` draws it: what the view does, in a bubble over the page. A phone has no
// pointer to rest, so the bubble shows while a finger holds the view past the platform's long-press time (Android's own tooltip) and for
// a moment after it lets go; the hold that showed it is not the view's press. The words are also the view's state description, so a
// screen reader says them after its name.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

/** How long the bubble stays once the finger that showed it lets go. */
private const val HELP_LINGER_MS = 1500L

/** Under the view, centred on it, above it where it does not fit below, 8 dp inside the window (the DOM's `place`). */
private class HelpPosition(private val gap: Int, private val edge: Int) : PopupPositionProvider {
  override fun calculatePosition(
    anchorBounds: IntRect,
    windowSize: IntSize,
    layoutDirection: LayoutDirection,
    popupContentSize: IntSize,
  ): IntOffset {
    val below = anchorBounds.bottom + gap
    val y = if (below + popupContentSize.height > windowSize.height - edge && anchorBounds.top - gap - popupContentSize.height >= edge) {
      anchorBounds.top - gap - popupContentSize.height
    } else below
    val centred = anchorBounds.left + anchorBounds.width / 2 - popupContentSize.width / 2
    val x = centred.coerceAtMost(windowSize.width - edge - popupContentSize.width).coerceAtLeast(edge)
    return IntOffset(x, y)
  }
}

/** `.help(text)`: the view's tooltip, shown by a hold, and its spoken description. `null` or empty: neither. */
fun Modifier.bloomHelp(text: String?): Modifier = if (text.isNullOrBlank()) this else composed {
  var shown by remember { mutableStateOf(false) }
  var released by remember { mutableStateOf(0) }
  val density = androidx.compose.ui.platform.LocalDensity.current
  if (shown) {
    LaunchedEffect(released) {
      if (released > 0) {
        delay(HELP_LINGER_MS)
        shown = false
      }
    }
    val position = remember(density) { with(density) { HelpPosition(6.dp.roundToPx(), 8.dp.roundToPx()) } }
    Popup(popupPositionProvider = position) {
      BasicText(
        text,
        Modifier
          .widthIn(max = 240.dp)
          .background(Colors.foreground, RoundedCornerShape(8.dp))
          .padding(horizontal = 8.dp, vertical = 4.dp),
        style = TextStyle(color = Colors.background, fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
      )
    }
  }
  semantics { stateDescription = text }.pointerInput(Unit) {
    awaitEachGesture {
      val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
      // Held past the long-press time, still on the view and not moved past the slop: the bubble's hold.
      val lifted = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
        while (true) {
          val event = awaitPointerEvent(PointerEventPass.Initial)
          val change = event.changes.firstOrNull { it.id == down.id } ?: break
          if (!change.pressed || (change.position - down.position).getDistance() > viewConfiguration.touchSlop) break
        }
        true
      }
      if (lifted != null) return@awaitEachGesture
      shown = true
      // The rest of this hold is the bubble's: the view's press never sees it end.
      while (true) {
        val event = awaitPointerEvent(PointerEventPass.Initial)
        event.changes.forEach { it.consume() }
        if (event.changes.none { it.pressed }) break
      }
      released += 1
    }
  }
}
