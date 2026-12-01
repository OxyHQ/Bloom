// Bloom's settings select on the Kotlin runtime: the compact select a settings row puts on its
// right (React Native's `SettingsSelect`: `select/Select.tsx`'s trigger, then its sheet of options
// through `SheetShell`), with React Native's geometry and paint at a phone's touch density.
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

/** One option of a select: what choosing it sets, and what it says (Bloom's `SettingsChoice`). */
class SettingsChoice<T>(val value: T, val label: String)

/**
 * The select's geometry on a phone: the trigger's sides, block and gap by size
 * (`SELECT_TRIGGER_SIZE_STYLE`, the compact field's 5dp block and 4dp gap), its value's type
 * (`VALUE_TYPE`) and chevron (`SELECT_CHEVRON_SIZE`); the option rows of the sheet
 * (`resolveMenuDensity` at `md`, touch).
 */
internal object SelectGeometry {
  /** A touch trigger is at least 44 tall (`minHeight: 44` under `useTouchInput`). */
  val touchHeight = 44.dp

  /** The compact trigger (`COMPACT_TRIGGER`): 5 above and below, 4 between the value and the chevron. */
  val compactBlock = 5.dp
  val compactGap = 4.dp

  /** The sheet's title (`styles.sheetHeader`): 16 across, 24 above, 8 below. */
  val headerInline = 16.dp
  val headerTop = 24.dp
  val headerBottom = 8.dp

  /** An option row: 44 tall, 8 in, 4 down, a 36 gutter at the end for the tick, a 10 corner. */
  val rowHeight = 44.dp
  val rowInset = 8.dp
  val rowBlock = 4.dp
  val rowGutter = 36.dp
  val rowCorner = 10.dp

  /** Between rows (`density.gap`). */
  val rowGap = 2.dp

  /** The tick: 16, centred in a 20 box 8 from the row's end. */
  val tick = 16.dp
  val tickBox = 20.dp
  val tickInset = 8.dp

  fun sides(size: ControlSize): Dp = when (size) {
    ControlSize.xs -> 8.dp
    ControlSize.sm -> 10.dp
    ControlSize.md -> 12.dp
    ControlSize.lg -> 16.dp
  }

  fun block(size: ControlSize): Dp = when (size) {
    ControlSize.xs -> 5.dp
    ControlSize.sm -> 6.dp
    ControlSize.md -> 7.dp
    ControlSize.lg -> 10.dp
  }

  fun gap(size: ControlSize): Dp = when (size) {
    ControlSize.xs -> 4.dp
    ControlSize.sm -> 6.dp
    ControlSize.md, ControlSize.lg -> 8.dp
  }

  fun chevron(size: ControlSize): Dp = when (size) {
    ControlSize.xs -> 14.dp
    ControlSize.sm -> 16.dp
    ControlSize.md -> 18.dp
    ControlSize.lg -> 20.dp
  }

  fun valueType(size: ControlSize) = when (size) {
    ControlSize.xs -> Font.caption1Medium
    ControlSize.sm -> Font.body2Medium
    ControlSize.md -> Font.bodyMedium
    ControlSize.lg -> Font.headlineMedium
  }
}

/**
 * `SettingsSelect(label, $selection, items)`: the trigger, a pill of the field's rest border and
 * Bloom's raised paint showing the chosen option's label and a chevron; pressed, Bloom's sheet of
 * the options under [label], the chosen one highlighted and ticked. Choosing one closes the sheet
 * and then sets [selection] (React Native's `close(() => onValueChange(value))`). `.compact(false)`
 * keeps the size's own block and gap; `.disabled()` paints the quiet field and opens nothing.
 * [width] sizes the web's anchored list and is not drawn by the sheet a phone opens.
 */
@Composable
fun <T> SettingsSelect(
  label: String,
  selection: Binding<T>,
  items: List<SettingsChoice<T>>,
  compact: Boolean = true,
  size: ControlSize = ControlSize.md,
  disabled: Boolean = false,
  width: Dp? = null,
  modifier: Modifier = Modifier,
) {
  var open by remember { mutableStateOf(false) }
  // The option chosen in the sheet, set once the sheet has left.
  var chosen by remember { mutableStateOf<SettingsChoice<T>?>(null) }
  val value = selection.get()
  val display = items.firstOrNull { it.value == value }?.label ?: value?.toString() ?: ""
  val shape = RoundedCornerShape(50)
  val p = BloomTheme.palette
  val fill = Colors.surface
  Row(
    modifier
      .heightIn(min = SelectGeometry.touchHeight)
      .bloomMaterial(shape, fill)
      .border(1.dp, p.input, shape)
      .clip(shape)
      .clickable(
        interactionSource = remember { MutableInteractionSource() },
        indication = null,
        enabled = !disabled,
        role = Role.Button,
      ) { open = true }
      .semantics {
        contentDescription = label
        if (display.isNotEmpty()) stateDescription = display
      }
      .padding(
        horizontal = SelectGeometry.sides(size),
        vertical = if (compact) SelectGeometry.compactBlock else SelectGeometry.block(size),
      ),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(
      if (compact) SelectGeometry.compactGap else SelectGeometry.gap(size),
      Alignment.Start,
    ),
  ) {
    Text(
      display,
      font = SelectGeometry.valueType(size),
      foreground = if (disabled) Colors.textTertiary else Colors.foreground,
      lines = 1,
      modifier = Modifier.weight(1f, fill = false),
    )
    SelectChevron(SelectGeometry.chevron(size), Colors.muted)
  }
  BloomSheet(
    open = open,
    onOpenChange = { open = it },
    label = label,
    gap = SelectGeometry.rowGap,
    header = {
      Box(
        Modifier.fillMaxWidth().padding(
          start = SelectGeometry.headerInline,
          end = SelectGeometry.headerInline,
          top = SelectGeometry.headerTop,
          bottom = SelectGeometry.headerBottom,
        ),
      ) { Text(label, font = Font.title2Semibold, foreground = Colors.foreground) }
    },
    onClosed = {
      chosen?.let { selection.set(it.value) }
      chosen = null
    },
  ) {
    for (item in items) {
      SelectOption(item.label, selected = item.value == value) {
        chosen = item
        open = false
      }
    }
  }
}

/** A select's option row (`SelectItem`): highlighted when chosen or pressed, its tick at the end. */
@Composable
private fun SelectOption(label: String, selected: Boolean, onPress: () -> Unit) {
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  val highlighted = pressed || selected
  Box(
    Modifier
      .fillMaxWidth()
      .heightIn(min = SelectGeometry.rowHeight)
      .clip(RoundedCornerShape(SelectGeometry.rowCorner))
      .background(if (highlighted) Colors.surface else Color.Transparent)
      .clickable(interactionSource = source, indication = null) { onPress() }
      .semantics {
        role = Role.RadioButton
        this.selected = selected
      },
    contentAlignment = Alignment.CenterStart,
  ) {
    Text(
      label,
      font = Font.body,
      foreground = Colors.foreground,
      lines = 1,
      modifier = Modifier.padding(
        start = SelectGeometry.rowInset,
        end = SelectGeometry.rowGutter,
        top = SelectGeometry.rowBlock,
        bottom = SelectGeometry.rowBlock,
      ),
    )
    if (selected) {
      Box(
        Modifier.align(Alignment.CenterEnd).padding(end = SelectGeometry.tickInset).width(SelectGeometry.tickBox),
        contentAlignment = Alignment.Center,
      ) { Icon(Icons.check, foreground = Colors.muted, modifier = Modifier.size(SelectGeometry.tick)) }
    }
  }
}

/** Bloom's `SelectChevron`: a 16-unit chevron down, stroked 2 with round caps. */
@Composable
private fun SelectChevron(size: Dp, color: Color) {
  Canvas(Modifier.size(size)) {
    val s = this.size.width / 16f
    scale(s, s, pivot = androidx.compose.ui.geometry.Offset.Zero) {
      val path = Path().apply {
        moveTo(4f, 7f)
        lineTo(7.29289f, 10.2929f)
        cubicTo(7.68342f, 10.6834f, 8.31658f, 10.6834f, 8.70711f, 10.2929f)
        lineTo(12f, 7f)
      }
      drawPath(path, color, style = Stroke(width = 2f, cap = StrokeCap.Round))
    }
  }
}
