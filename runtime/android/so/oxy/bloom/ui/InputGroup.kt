// `InputGroup { … }` and `InputGroupAddon { … }` on Android, as the DOM's `input-group.ts` draws them (the kit's
// `input-group/InputGroup.tsx`). The group IS a text field's shell with its adornment slots opened up: the field's fill on the
// material, its resting 1 outline and its 2 ring in the primary colour while anything in the group has focus (none once invalid or
// disabled), at least the field's height for its size and the field's side padding. A field inside draws bare (`LocalInputGroup`):
// the group paints the one shell and the field fills the middle.
//
//   leading addon    an addon before the group's first other child: 2 before the control
//   trailing addon   one after it: 8 after the control
//   divider          a hairline on the addon's inner edge, 6 in from the shell's top and bottom, 8 from the addon's content
//   flush            the addon reaches 4 from the shell's edge
//
// An addon's words are a quiet label (the field's hint colour, `body` regular). The group's size, invalid and disabled states reach
// every field in it.
package so.oxy.bloom.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

/** What a group tells the fields in it: its size, invalid and disabled. A field under it draws bare. */
class InputGroupState(val size: ControlSize, val invalid: Boolean, val disabled: Boolean)

val LocalInputGroup = staticCompositionLocalOf<InputGroupState?> { null }

/** An addon, as the group's layout reads it (its `layoutId`). */
private class AddonSlot(val divider: Boolean, val flush: Boolean)

/** How close a flush addon sits to the shell's edge. */
private val ADDON_EDGE_INSET = 4.dp
/** Before the control from a leading addon, after it to a trailing one. */
private val LEADING_GAP = 2.dp
private val TRAILING_GAP = 8.dp
/** Between an addon's content and its divider; the divider's inset from the shell's top and bottom. */
private val DIVIDER_GAP = 8.dp
private val DIVIDER_INSET = 6.dp

/** `InputGroup { InputGroupAddon("https://"); TextField($domain, "Domain"); InputGroupAddon(".so") }`: one field's shell around them. */
@Composable @androidx.compose.ui.UiComposable
fun InputGroup(
  size: ControlSize = ControlSize.md,
  invalid: Boolean = false,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val field = LocalFieldControl.current
  val isInvalid = invalid || field?.invalid == true
  val isDisabled = disabled || field?.disabled == true
  val palette = fieldPalette()
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(FIELD_RADIUS)
  val fill = if (isInvalid) palette.backgroundInvalid else palette.background
  val ring = if (!isInvalid && !isDisabled && focused) palette.ringFocus else Colors.transparent
  val edge = if (adaptiveTouch) maxOf(fieldHeight(size), ChromeMetrics.touchTarget) else fieldHeight(size)
  var shell = modifier.fillMaxWidth().heightIn(min = edge).bloomMaterial(shape, fill)
  if (!isInvalid) shell = shell.border(1.dp, palette.restBorder, shape)
  shell = shell.border(2.dp, ring, shape).onFocusChanged { focused = it.hasFocus }
  if (isDisabled) shell = shell.semantics { disabled() }
  val line = palette.restBorder
  // Where each divider is drawn, measured with the children (x from the start of the shell).
  val dividers = remember { mutableListOf<Int>() }
  val padding = fieldPadding(size)
  CompositionLocalProvider(LocalInputGroup provides InputGroupState(size, isInvalid, isDisabled)) {
    Layout(
      content,
      shell.drawBehind {
        val w = 1.dp.toPx()
        val inset = DIVIDER_INSET.toPx()
        for (x in dividers) {
          val at = if (layoutDirection == LayoutDirection.Rtl) this.size.width - x - w else x.toFloat()
          drawRect(line, topLeft = Offset(at, inset), size = Size(w, (this.size.height - 2 * inset).coerceAtLeast(0f)))
        }
      },
    ) { measurables, constraints ->
      val slots = measurables.map { it.layoutId as? AddonSlot }
      val firstControl = slots.indexOfFirst { it == null }
      val leading = { i: Int -> firstControl == -1 || i < firstControl }
      val divider = 1.dp.roundToPx() + DIVIDER_GAP.roundToPx()
      // The room each child takes before and after itself, beside its content.
      val before = IntArray(measurables.size)
      val after = IntArray(measurables.size)
      slots.forEachIndexed { i, slot ->
        if (slot == null) return@forEachIndexed
        if (leading(i)) after[i] = LEADING_GAP.roundToPx() + if (slot.divider) divider else 0
        else before[i] = TRAILING_GAP.roundToPx() + if (slot.divider) divider else 0
      }
      val firstSlot = slots.firstOrNull()
      val lastSlot = slots.lastOrNull()
      val start = if (firstSlot?.flush == true && leading(0)) ADDON_EDGE_INSET.roundToPx() else padding.roundToPx()
      val end = if (lastSlot?.flush == true && !leading(slots.lastIndex)) ADDON_EDGE_INSET.roundToPx() else padding.roundToPx()
      val width = if (constraints.hasBoundedWidth) constraints.maxWidth else constraints.minWidth
      // An addon is at most the shell's rung tall: a Button's larger touch target never makes the shell taller (the kit's group is
      // its rung high).
      val loose = Constraints(maxHeight = minOf(constraints.maxHeight, edge.roundToPx()))
      // The addons first, at their own width; the controls share what is left (the first one takes it all, as the kit's
      // middle child stretches).
      val placeables = arrayOfNulls<androidx.compose.ui.layout.Placeable>(measurables.size)
      var used = start + end
      measurables.forEachIndexed { i, m ->
        if (slots[i] != null) {
          val p = m.measure(loose)
          placeables[i] = p
          used += p.width + before[i] + after[i]
        }
      }
      var left = (width - used).coerceAtLeast(0)
      measurables.forEachIndexed { i, m ->
        if (slots[i] == null) {
          // As tall as the shell at least: the field's part of it takes the press that focuses it.
          val p = m.measure(Constraints(minWidth = left, maxWidth = left, minHeight = constraints.minHeight, maxHeight = constraints.maxHeight))
          placeables[i] = p
          left = 0
        }
      }
      val height = maxOf(constraints.minHeight, placeables.maxOfOrNull { it?.height ?: 0 } ?: 0)
      dividers.clear()
      layout(width, height) {
        var x = start
        placeables.forEachIndexed { i, p ->
          p ?: return@forEachIndexed
          x += before[i]
          p.placeRelative(x, (height - p.height) / 2)
          val slot = slots[i]
          if (slot?.divider == true) {
            if (leading(i)) dividers += x + p.width + DIVIDER_GAP.roundToPx()
            else dividers += x - DIVIDER_GAP.roundToPx() - 1.dp.roundToPx()
          }
          x += p.width + after[i]
        }
      }
    }
  }
}

/** `InputGroupAddon { … }`: what sits beside the group's control (a glyph, words, a Button, a `Kbd`); its words are a quiet label. */
@Composable @androidx.compose.ui.UiComposable
fun InputGroupAddon(
  divider: Boolean = false,
  flush: Boolean = false,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val group = LocalInputGroup.current
  val palette = fieldPalette()
  val ink: Color = if (group?.disabled == true) palette.textDisabled else palette.hint
  Row(
    modifier.layoutId(AddonSlot(divider, flush)),
    horizontalArrangement = Arrangement.spacedBy(4.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    CompositionLocalProvider(LocalForeground provides ink, LocalLabelType provides (Font.bodyRegular to androidx.compose.ui.text.font.FontWeight.Normal)) {
      content()
    }
  }
}

/** `InputGroupAddon("https://")`: words beside the control, as a quiet label (one line). */
@Composable @androidx.compose.ui.UiComposable
fun InputGroupAddon(
  text: String,
  divider: Boolean = false,
  flush: Boolean = false,
  modifier: Modifier = Modifier,
) = InputGroupAddon(divider, flush, modifier) { Text(text, lines = 1L) }
