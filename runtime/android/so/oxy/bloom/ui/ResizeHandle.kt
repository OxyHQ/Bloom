// `ResizeHandle { distance in … }` on Android, as the DOM's `resize-handle.ts` draws it (kit `src/layout/ResizeHandle.tsx`): the separator between two
// panes that resizes them, the room between the two in the stack they are in (8 across by default; `.frame` sets it).
//
// - A drag tells `onResize` the distance from where it started along the axis (reversed right to left, so a positive distance always widens the pane
//   before it); `onResizeStart` runs as it starts and `onResizeEnd` as it ends or is cancelled. The strip is the room: Compose's minimum touch size widens it
//   where the panes beside it do not take the touch.
// - With `onNudge`, the handle takes the keyboard's focus and the arrow keys along its axis nudge it 16; assistive technology has the same two steps as actions.
// - `.thickness` is the web's hit strip; Android takes it and draws the strip as the room.
// - The grip (`.style(.grip)`): a 15 by 25 box (25 by 15 along `.axis(.horizontal)`), radius 4, a hairline in the border colour on the page's background, three
//   1 by 13 lines 2 apart in the muted ink, shown under a pointer, the keyboard or a drag. The pill (`.style(.pill)`): a 4 by 36 bar, radius 2, in the
//   foreground colour, at 32% under a pointer or the keyboard and 55% while it drags.
package so.oxy.bloom.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

/** `.style(…)` of a resize handle: a panel edge's grip, or a split's pill. */
enum class ResizeHandleStyle { grip, pill }

/** The step of an arrow key, in points (the kit's: no faster with Shift). */
private const val NUDGE = 16.0
/** The room between the panes when the app gives none: the shell's panel gap. */
private val GAP = 8.dp
/** What the separator is called when the app names it nothing (the kit's `resizePanels`). */
private const val LABEL = "Resize panels"
/** The pill's presence over the foreground colour: under a pointer or the keyboard, and while it drags. */
private const val PILL_HOVER = 0.32f
private const val PILL_DRAG = 0.55f

/**
 * The grip a resize handle shows, which the Deck's separators show too: 15 by 25 ([across] false, a column's edge) or 25 by 15, radius 4, a hairline in the
 * border colour on the page's background, three 13-long lines 2 apart in the muted ink, faded in and out over 150ms.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun SeparatorGrip(vertical: Boolean, shown: Boolean) {
  val opacity by animateFloatAsState(if (shown) 1f else 0f, tween(150), label = "grip")
  val shape = RoundedCornerShape(4.dp)
  val line = Modifier.background(Colors.muted)
  val box = Modifier.requiredSize(if (vertical) 15.dp else 25.dp, if (vertical) 25.dp else 15.dp).alpha(opacity)
    .background(Colors.background, shape).border(Dp.Hairline, Colors.border, shape)
  if (vertical) {
    Row(box, horizontalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
      repeat(3) { Box(line.size(1.dp, 13.dp)) }
    }
  } else {
    Column(box, verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally) {
      repeat(3) { Box(line.size(13.dp, 1.dp)) }
    }
  }
}

/** `ResizeHandle(onResize)`: the separator between two panes; [onResize] is told the distance from where the drag started. */
@Composable @androidx.compose.ui.UiComposable
fun ResizeHandle(
  onResize: (Double) -> Unit,
  axis: Axis = Axis.vertical,
  style: ResizeHandleStyle = ResizeHandleStyle.grip,
  onResizeStart: (() -> Unit)? = null,
  onResizeEnd: (() -> Unit)? = null,
  onNudge: ((Double) -> Unit)? = null,
  label: String? = null,
  // The web's hit strip across the room; here the strip is the room, which Compose's minimum touch size widens where the panes do not take the touch.
  @Suppress("UNUSED_PARAMETER") thickness: Dp? = null,
  modifier: Modifier = Modifier,
) {
  val horizontal = axis == Axis.horizontal
  val resize by rememberUpdatedState(onResize)
  val started by rememberUpdatedState(onResizeStart)
  val ended by rememberUpdatedState(onResizeEnd)
  val nudge by rememberUpdatedState(onNudge)
  val interaction = remember { MutableInteractionSource() }
  val hovered by interaction.collectIsHoveredAsState()
  val focused by interaction.collectIsFocusedAsState()
  var dragging by remember { mutableStateOf(false) }
  val density = LocalDensity.current.density
  // A positive distance widens the pane before the handle, whichever way the line reads.
  val flip = if (!horizontal && LocalLayoutDirection.current == LayoutDirection.Rtl) -1.0 else 1.0
  val name = label ?: LABEL
  // The caller's frame first: it sets the room; the default room is what is left of the constraint otherwise.
  val room = if (horizontal) modifier.height(GAP).fillMaxWidth() else modifier.width(GAP).fillMaxHeight()
  val gestures = Modifier.pointerInput(horizontal, flip) {
    var moved = 0f
    val start: (androidx.compose.ui.geometry.Offset) -> Unit = {
      moved = 0f
      dragging = true
      started?.invoke()
    }
    val stop: () -> Unit = {
      dragging = false
      ended?.invoke()
    }
    if (horizontal) {
      detectVerticalDragGestures(onDragStart = start, onDragEnd = stop, onDragCancel = stop) { change, amount ->
        change.consume()
        moved += amount
        resize(moved / density.toDouble())
      }
    } else {
      detectHorizontalDragGestures(onDragStart = start, onDragEnd = stop, onDragCancel = stop) { change, amount ->
        change.consume()
        moved += amount
        resize(moved / density.toDouble() * flip)
      }
    }
  }
  val keys = if (onNudge == null) Modifier else Modifier.focusable(interactionSource = interaction).onKeyEvent { event ->
    if (event.type != KeyEventType.KeyDown) return@onKeyEvent false
    val step = when (event.key) {
      if (horizontal) Key.DirectionUp else Key.DirectionLeft -> -NUDGE
      if (horizontal) Key.DirectionDown else Key.DirectionRight -> NUDGE
      else -> 0.0
    }
    if (step == 0.0) return@onKeyEvent false
    nudge?.invoke(step * flip)
    true
  }
  Box(
    room.hoverable(interaction).then(keys).then(gestures).semantics {
      contentDescription = name
      if (onNudge != null) {
        customActions = listOf(
          CustomAccessibilityAction("Shrink") { nudge?.invoke(-NUDGE); true },
          CustomAccessibilityAction("Grow") { nudge?.invoke(NUDGE); true },
        )
      }
    },
    contentAlignment = Alignment.Center,
  ) {
    when (style) {
      ResizeHandleStyle.grip -> SeparatorGrip(vertical = !horizontal, shown = hovered || focused || dragging)
      ResizeHandleStyle.pill -> {
        val target = if (dragging) PILL_DRAG else if (hovered || focused) PILL_HOVER else 0f
        val opacity by animateFloatAsState(target, tween(150), label = "pill")
        Box(
          Modifier.requiredSize(if (horizontal) 36.dp else 4.dp, if (horizontal) 4.dp else 36.dp).alpha(opacity)
            .background(Colors.foreground, RoundedCornerShape(2.dp)),
        )
      }
    }
  }
}
