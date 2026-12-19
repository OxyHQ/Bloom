package so.oxy.bloom.ui

import android.os.SystemClock
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.dismiss
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import so.oxy.bloom.std.Binding

/**
 * Where a view that presents a popover is (`.popover($open, Popover { … })`): its box in the window, and when it was last pressed.
 * The view records both ([bloomPopoverAnchor]); the popover ([BloomPopover]) is placed against the box, and a press on the view is
 * not a press outside it.
 */
class BloomPopoverAnchor {
  internal var bounds by mutableStateOf<IntRect?>(null)
  internal var pressedAt = 0L
}

@Composable @androidx.compose.ui.UiComposable
fun rememberBloomPopoverAnchor(): BloomPopoverAnchor = remember { BloomPopoverAnchor() }

/** The view a popover hangs from: its box in the window, and its presses (seen first, never consumed). */
fun Modifier.bloomPopoverAnchor(anchor: BloomPopoverAnchor): Modifier =
  onGloballyPositioned { coordinates ->
    val r = coordinates.boundsInWindow()
    anchor.bounds = IntRect(r.left.roundToInt(), r.top.roundToInt(), r.right.roundToInt(), r.bottom.roundToInt())
  }.pointerInput(anchor) {
    awaitEachGesture {
      awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
      anchor.pressedAt = SystemClock.uptimeMillis()
    }
  }

/** A popover's offsets as an app writes them: a space token (a [Dp]) or points. */
fun bloomPopoverDp(value: Dp): Dp = value
fun bloomPopoverDp(value: Double): Dp = value.dp
fun bloomPopoverDp(value: Long): Dp = value.toInt().dp
fun bloomPopoverDp(value: Int): Dp = value.dp

/** The gap between the view and its popover (the web's `DEFAULT_SIDE_OFFSET`), and how close to the window's edge it may sit. */
private val POPOVER_OFFSET = 4.dp
private val POPOVER_GUTTER = 8.dp
private val POPOVER_CORNER = 16.dp
private val POPOVER_PADDING = 6.dp
/** A press outside that lands on the view within this long is the view's own (the outside touch and the view's press arrive apart). */
private const val ANCHOR_PRESS_MS = 300L

/**
 * `.popover($open, Popover { … })`: while [presented] holds, [content] in a panel against [side] of the view [anchor] records,
 * aligned to its start, centre or end, [sideOffset] away and shifted [alignOffset] along it, flipped when it does not fit, clamped
 * inside the window, as wide as its content (SwiftUI's popover, at most the window less its gutters) unless it has a [width] of its
 * own or is [viewWide] (`.frame(width: .full)`: as wide as the view, a select's list under its field). It takes no focus (a text field under it keeps the
 * keyboard and its typing), a press outside it writes [presented] false, a press on the view leaves it open. Its material is the
 * anchored menu's glass, as the web's popover is the menus' surface.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomPopover(
  anchor: BloomPopoverAnchor,
  presented: Binding<Boolean>,
  side: String = "bottom",
  align: String = "start",
  sideOffset: Dp = POPOVER_OFFSET,
  alignOffset: Dp = 0.dp,
  width: Dp? = null,
  viewWide: Boolean = false,
  label: String? = null,
  content: @Composable ColumnScope.() -> Unit,
) {
  if (!presented.get()) return
  val bounds = anchor.bounds ?: return
  val density = LocalDensity.current
  val presenter = LocalView.current
  val scope = rememberCoroutineScope()
  val latest by rememberUpdatedState(presented)
  val positioner = remember(bounds, side, align, sideOffset, alignOffset, density) {
    PopoverPositioner(
      bounds = bounds,
      above = side == "top",
      align = align,
      offset = with(density) { sideOffset.roundToPx() },
      alignOffset = with(density) { alignOffset.roundToPx() },
      gutter = with(density) { POPOVER_GUTTER.roundToPx() },
    )
  }
  val panelWidth = width ?: if (viewWide) with(density) { bounds.width.toDp() } else null
  val widest = (LocalConfiguration.current.screenWidthDp.dp - POPOVER_GUTTER * 2).coerceAtLeast(0.dp)
  Popup(
    popupPositionProvider = positioner,
    onDismissRequest = {
      // The touch outside and the view's own press arrive apart: wait for the view's, and a press on the view leaves it open.
      scope.launch {
        delay(48)
        if (SystemClock.uptimeMillis() - anchor.pressedAt > ANCHOR_PRESS_MS) latest.set(false)
      }
    },
    properties = PopupProperties(focusable = false, dismissOnBackPress = true, dismissOnClickOutside = true),
  ) {
    var glassOrigin by remember { mutableStateOf<Offset?>(null) }
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(POPOVER_CORNER)
    Box(
      Modifier
        .then(if (panelWidth != null) Modifier.width(panelWidth) else Modifier.widthIn(max = widest))
        .onGloballyPositioned { glassOrigin = it.localToScreen(Offset.Zero) }
        .clip(shape)
        .bloomSheetGlass(presenter, POPOVER_CORNER, true) { glassOrigin }
        .semantics {
          if (label != null) contentDescription = label
          dismiss { latest.set(false); true }
        },
    ) {
      Column(
        Modifier
          .heightIn(max = (LocalConfiguration.current.screenHeightDp * 0.5f).dp)
          .verticalScroll(rememberScrollState())
          .padding(POPOVER_PADDING),
      ) {
        CompositionLocalProvider(LocalSheetContent provides true) { content() }
      }
    }
  }
}

/** The web's `placeCard`: the preferred side when it fits, else the other when it fits, else the side with more room; clamped. */
private class PopoverPositioner(
  private val bounds: IntRect,
  private val above: Boolean,
  private val align: String,
  private val offset: Int,
  private val alignOffset: Int,
  private val gutter: Int,
) : PopupPositionProvider {
  override fun calculatePosition(
    anchorBounds: IntRect,
    windowSize: IntSize,
    layoutDirection: LayoutDirection,
    popupContentSize: IntSize,
  ): IntOffset {
    val w = popupContentSize.width
    val h = popupContentSize.height
    val fitsBelow = bounds.bottom + offset + h <= windowSize.height - gutter
    val fitsAbove = bounds.top - offset - h >= gutter
    val moreAbove = bounds.top > windowSize.height - bounds.bottom
    val over = if (above) fitsAbove || (!fitsBelow && moreAbove) else !fitsBelow && (fitsAbove || moreAbove)
    val rtl = layoutDirection == LayoutDirection.Rtl
    val start = if (rtl) bounds.right - w else bounds.left
    val end = if (rtl) bounds.left else bounds.right - w
    val base = when (align) {
      "end", "trailing" -> end
      "center" -> (bounds.left + bounds.right) / 2 - w / 2
      else -> start
    }
    val shift = if (rtl) -alignOffset else alignOffset
    val x = (base + shift).coerceIn(gutter, (windowSize.width - gutter - w).coerceAtLeast(gutter))
    val y = if (over) {
      (bounds.top - offset - h).coerceAtLeast(gutter)
    } else {
      (bounds.bottom + offset).coerceIn(gutter, (windowSize.height - gutter - h).coerceAtLeast(gutter))
    }
    return IntOffset(x, y)
  }
}

/** The web's `hover-card.ts`: how long the pointer rests before the card opens, how long it stays after it leaves, its gap and its inset. */
private const val HOVER_CARD_OPEN_MS = 400L
private const val HOVER_CARD_CLOSE_MS = 150L
private val HOVER_CARD_OFFSET = 8.dp
private val HOVER_CARD_INSET = 15.dp

/**
 * `HoverCard(trigger) { card }` (the web's `hover-card.ts`): [trigger] drawn as it is, and [card] in a panel against it while
 * [presented] holds. A mouse or a pen resting on the trigger opens it after 400 ms and leaving the trigger and the card closes it
 * after 150 ms (one timer: a pending open and a pending close never both fire); a press on the trigger closes it. A touch opens
 * nothing: a tap is a press, which the trigger owns, so a phone shows the card only when the app presents it. Placed as a popover is
 * ([PopoverPositioner]): below the trigger and centred on it by default, flipped when it does not fit, 8 away. [padded] draws the
 * panel (the overlay glass, 15 inside it); `false` leaves the card's own surface bare. A press outside closes it, as BACK does.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomHoverCard(
  presented: Binding<Boolean>? = null,
  side: String = "bottom",
  align: String = "center",
  padded: Boolean = true,
  disabled: Boolean = false,
  label: String? = null,
  modifier: Modifier = Modifier,
  trigger: @Composable () -> Unit,
  card: @Composable ColumnScope.() -> Unit,
) {
  var own by remember { mutableStateOf(false) }
  val open = presented ?: Binding({ own }, { own = it })
  val latest by rememberUpdatedState(open)
  val off by rememberUpdatedState(disabled)
  val anchor = rememberBloomPopoverAnchor()
  val scope = rememberCoroutineScope()
  val timer = remember { arrayOfNulls<kotlinx.coroutines.Job>(1) }
  // One timer: whatever was scheduled is replaced, and the binding is written only when the value would change.
  val schedule = { next: Boolean, ms: Long ->
    timer[0]?.cancel()
    timer[0] = scope.launch {
      delay(ms)
      if (latest.get() != next && !(next && off)) latest.set(next)
    }
  }
  val close = {
    timer[0]?.cancel()
    if (latest.get()) latest.set(false)
  }
  androidx.compose.runtime.LaunchedEffect(disabled) { if (disabled) close() }
  Box(
    modifier
      .bloomPopoverAnchor(anchor)
      .pointerInput(Unit) {
        awaitPointerEventScope {
          while (true) {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            val hovers = event.changes.any { it.type != PointerType.Touch }
            when (event.type) {
              PointerEventType.Enter -> if (hovers && !off) schedule(true, HOVER_CARD_OPEN_MS)
              PointerEventType.Exit -> if (hovers) schedule(false, HOVER_CARD_CLOSE_MS)
              // A press on the trigger goes where it goes; the card that was about to open never does.
              PointerEventType.Press -> close()
              else -> {}
            }
          }
        }
      },
    propagateMinConstraints = true,
  ) {
    trigger()
  }
  if (!open.get() || disabled) return
  val bounds = anchor.bounds ?: return
  val density = LocalDensity.current
  val presenter = LocalView.current
  val positioner = remember(bounds, side, align, density) {
    PopoverPositioner(
      bounds = bounds,
      above = side == "top",
      align = align,
      offset = with(density) { HOVER_CARD_OFFSET.roundToPx() },
      alignOffset = 0,
      gutter = with(density) { POPOVER_GUTTER.roundToPx() },
    )
  }
  Popup(
    popupPositionProvider = positioner,
    onDismissRequest = {
      // A press on the trigger is its own (it closes the card itself); any other press outside closes it.
      scope.launch {
        delay(48)
        if (SystemClock.uptimeMillis() - anchor.pressedAt > ANCHOR_PRESS_MS) close()
      }
    },
    properties = PopupProperties(focusable = false, dismissOnBackPress = true, dismissOnClickOutside = true),
  ) {
    var glassOrigin by remember { mutableStateOf<Offset?>(null) }
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(POPOVER_CORNER)
    val panel = Modifier
      .widthIn(max = (LocalConfiguration.current.screenWidthDp.dp - POPOVER_GUTTER * 2))
      .pointerInput(Unit) {
        awaitPointerEventScope {
          while (true) {
            val event = awaitPointerEvent()
            if (event.changes.all { it.type == PointerType.Touch }) continue
            // The pointer on the card keeps it up; leaving it closes it after the delay, as leaving the trigger does.
            when (event.type) {
              PointerEventType.Enter -> timer[0]?.cancel()
              PointerEventType.Exit -> schedule(false, HOVER_CARD_CLOSE_MS)
              else -> {}
            }
          }
        }
      }
      .semantics {
        contentDescription = label ?: "Hover card"
        dismiss { close(); true }
      }
    val drawn = if (padded) {
      panel
        .onGloballyPositioned { glassOrigin = it.localToScreen(Offset.Zero) }
        .clip(shape)
        .bloomSheetGlass(presenter, POPOVER_CORNER, true) { glassOrigin }
    } else {
      panel
    }
    Column(if (padded) drawn.padding(HOVER_CARD_INSET) else drawn) {
      CompositionLocalProvider(LocalSheetContent provides true) { card() }
    }
  }
}
