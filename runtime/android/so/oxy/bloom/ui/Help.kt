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
import androidx.compose.runtime.Composable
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

/** Under the view (or above it, `top`), centred on it, on the other side where it does not fit, 8 dp inside the window (the DOM's `place`). */
private class HelpPosition(private val gap: Int, private val edge: Int, private val top: Boolean) : PopupPositionProvider {
  override fun calculatePosition(
    anchorBounds: IntRect,
    windowSize: IntSize,
    layoutDirection: LayoutDirection,
    popupContentSize: IntSize,
  ): IntOffset {
    val below = anchorBounds.bottom + gap
    val above = anchorBounds.top - gap - popupContentSize.height
    val fitsBelow = below + popupContentSize.height <= windowSize.height - edge
    val fitsAbove = above >= edge
    val y = if (top) (if (fitsAbove || !fitsBelow) above else below) else (if (fitsBelow || !fitsAbove) below else above)
    val centred = anchorBounds.left + anchorBounds.width / 2 - popupContentSize.width / 2
    val x = centred.coerceAtMost(windowSize.width - edge - popupContentSize.width).coerceAtLeast(edge)
    return IntOffset(x, y)
  }
}

/** `Tooltip(…).side(…)`: the side of its trigger the bubble prefers. */
enum class TooltipSide { top, bottom }

/** `Tooltip(…).size(…)`: the kit's sizes, `sm` 12 on 16 medium 6 by 10 in with an 8 corner, `md` 14 on 20 medium 8 by 12 in with a 10 corner. */
enum class TooltipSize { sm, md }

/** The bubble's look: `.help`'s own (12 on 16 medium, 4 by 8 in, an 8 corner) or a `Tooltip`'s size. */
private class BubbleLook(val padH: Int, val padV: Int, val corner: Int, val size: Int, val line: Int, val tracking: Double)

private val HelpLook = BubbleLook(8, 4, 8, 12, 16, 0.0)
private fun TooltipSize.look() = if (this == TooltipSize.md) BubbleLook(12, 8, 10, 14, 20, 0.0) else BubbleLook(10, 6, 8, 12, 16, 0.15)

/**
 * The bubble that describes a view: its words over the page while a finger holds the view past the long-press time (and a moment after
 * it lets go), or while `shown` says so; `onShown` is told when a hold shows or hides it. The words are the view's state description.
 */
private fun Modifier.helpBubble(
  text: String,
  look: BubbleLook,
  top: Boolean = false,
  shown: Boolean? = null,
  onShown: ((Boolean) -> Unit)? = null,
): Modifier = composed {
  var held by remember { mutableStateOf(false) }
  var released by remember { mutableStateOf(0) }
  val density = androidx.compose.ui.platform.LocalDensity.current
  fun hold(on: Boolean) {
    held = on
    onShown?.invoke(on)
  }
  if (held) {
    LaunchedEffect(released) {
      if (released > 0) {
        delay(HELP_LINGER_MS)
        hold(false)
      }
    }
  }
  if (shown ?: held) {
    val position = remember(density, top) { with(density) { HelpPosition(6.dp.roundToPx(), 8.dp.roundToPx(), top) } }
    Popup(popupPositionProvider = position) {
      BasicText(
        text,
        Modifier
          .widthIn(max = 240.dp)
          .background(Colors.foreground, RoundedCornerShape(look.corner.dp))
          .padding(horizontal = look.padH.dp, vertical = look.padV.dp),
        style = TextStyle(
          color = Colors.background,
          fontSize = look.size.sp,
          lineHeight = look.line.sp,
          letterSpacing = look.tracking.sp,
          fontWeight = FontWeight.Medium,
        ),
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
      hold(true)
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

/** `.help(text)`: the view's tooltip, shown by a hold, and its spoken description. `null` or empty: neither. */
fun Modifier.bloomHelp(text: String?): Modifier = if (text.isNullOrBlank()) this else helpBubble(text, HelpLook)

/**
 * `Tooltip(trigger, text)` (the kit's `Tooltip`), as the DOM draws it: `.help`'s bubble around its trigger, which keeps its own box, set in
 * the kit's sizes (`sm` by default). A hold past the long-press time shows it (a pointer's `.openDelay` is the web's); `presented` shows it
 * while true and is told when a hold shows or hides it; `side` the side it prefers (under the trigger by default).
 */
@Composable @androidx.compose.ui.UiComposable
fun Tooltip(
  text: String,
  presented: so.oxy.bloom.std.Binding<Boolean>? = null,
  side: TooltipSide = TooltipSide.bottom,
  size: TooltipSize = TooltipSize.sm,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val bubble = if (text.isBlank()) Modifier else Modifier.helpBubble(
    text,
    size.look(),
    top = side == TooltipSide.top,
    shown = presented?.get(),
    onShown = presented?.let { binding -> { on: Boolean -> if (binding.get() != on) binding.set(on) } },
  )
  androidx.compose.foundation.layout.Box(modifier.then(bubble), propagateMinConstraints = true) { content() }
}
