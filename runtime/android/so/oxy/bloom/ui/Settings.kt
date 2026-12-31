// Bloom's settings family for the kotlin-compose backend (ADR 0003), drawn as Bloom's React Native
// components draw it (`src/settings-modal/SettingsRows.tsx`), in the settings palette's roles
// (`src/settings-modal/palette.ts`: `textSecondary` is the language's `muted`, `textTertiary` its
// `textTertiary`).
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.disabled as markDisabled
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

/**
 * `SettingsSection(label) { … }`: a labelled block, Bloom's `SettingsSection`. The heading (the
 * label in `body-2-medium`, the secondary text; `.description` under it, 2 apart, in
 * `body-2-regular`, the tertiary text; both `inset` from the sides, 12 by default) sits 8 above
 * the rows, which are 8 apart. `.trailing { … }` is an action at the top toolbar's end, bottom-aligned
 * with the heading, 12 from it. An empty label or description draws nothing, as React's falsy one.
 */
@Composable @androidx.compose.ui.UiComposable
fun SettingsSection(
  label: String? = null,
  description: String? = null,
  trailing: (@Composable () -> Unit)? = null,
  inset: Dp = 12.dp,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val title = label?.takeIf { it.isNotEmpty() }
  val note = description?.takeIf { it.isNotEmpty() }
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    val heading: (@Composable () -> Unit)? = if (title != null || note != null) {
      {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
          if (title != null) {
            BasicText(
              title,
              Modifier.padding(horizontal = inset),
              style = Font.body2.copy(color = Colors.muted, fontWeight = FontWeight.Medium),
            )
          }
          if (note != null) {
            BasicText(note, Modifier.padding(horizontal = inset), style = Font.body2.copy(color = Colors.textTertiary))
          }
        }
      }
    } else null
    if (trailing != null) {
      Row(
        Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Bottom,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
      ) {
        // `justify-content: space-between`: the heading shrinks, the action keeps its width at the end.
        Box(Modifier.weight(1f)) { heading?.invoke() }
        trailing()
      }
    } else {
      heading?.invoke()
    }
    content()
  }
}

/**
 * The native settings field and its choices (settings-select-parts, select/Select): a menu under the control, checked at
 * the current choice, or the single-choice sheet for a long list or `.menuStyle(.sheet)`. It is `Picker`'s pill and list too:
 * [placeholder] is what the pill says (in the quiet ink) while no choice holds the value, [itemDisabled] a choice that is faded and
 * chooses nothing, [presented] whether the list is open, both ways.
 */
@Composable @androidx.compose.ui.UiComposable
fun <T, V> SettingsSelect(
  label: String,
  selection: Binding<V>,
  items: List<T>,
  // A choice's value: a string, or any value the binding holds (`ThreadSort`, a record's `value`), told apart by equality.
  itemValue: (T) -> V,
  itemLabel: (T) -> String,
  compact: Boolean = true,
  size: ControlSize = ControlSize.md,
  disabled: Boolean = false,
  menuStyle: MenuStyle = MenuStyle.platform,
  placeholder: String? = null,
  itemDisabled: (T) -> Boolean = { false },
  presented: Binding<Boolean>? = null,
  modifier: Modifier = Modifier,
) {
  val value = selection.get()
  val chosen = items.firstOrNull { itemValue(it) == value }
  val display = chosen?.let(itemLabel) ?: placeholder ?: value.toString()
  val enabled = !disabled && LocalFieldControl.current?.disabled != true
  var own by rememberSaveable(enabled) { mutableStateOf(false) }
  val open = presented?.get() ?: own
  val setOpen: (Boolean) -> Unit = { next -> if (presented != null) presented.set(next) else own = next }
  val geometry = if (adaptiveTouch) SelectGeometry.lg else when (size) {
    ControlSize.xs -> SelectGeometry.xs
    ControlSize.sm -> SelectGeometry.sm
    ControlSize.md -> SelectGeometry.md
    ControlSize.lg, ControlSize.xl -> SelectGeometry.lg
  }
  val show = { setOpen(true) }
  val ink = if (!enabled) Colors.textTertiary else if (chosen == null && placeholder != null) Colors.muted else Colors.foreground
  // The pill: on the glass menu the menu's own anchor takes the tap, so it is not a button of its own there.
  val pill: @Composable (Boolean) -> Unit = { interactive ->
    Row(
      Modifier
        .background(Colors.surface, CircleShape)
        .border(1.dp, Colors.input, CircleShape)
        .clip(CircleShape)
        .clearAndSetSemantics {
          role = Role.Button
          contentDescription = label
          stateDescription = display
          if (enabled) onClick { show(); true } else markDisabled()
        }
        .then(if (interactive) Modifier.clickable(enabled = enabled, role = Role.Button, onClick = show) else Modifier)
        .heightIn(min = ChromeMetrics.control)
        .padding(horizontal = geometry.side.dp, vertical = if (compact) 5.dp else geometry.block.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(if (compact) 4.dp else geometry.gap.dp),
    ) {
      BasicText(
        display,
        modifier = Modifier.weight(1f, fill = false),
        style = rampStyle(geometry.font, ink),
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
      )
      SelectChevron(geometry.glyph.dp, Colors.muted)
    }
  }
  // The engine's glass menu where the device draws it: the current choice checked, the panel grown out of the control.
  if (enabled && menuStyle != MenuStyle.sheet && items.size <= AnchoredMenuGeometry.LONG && supportsGlassMenu()) {
    GlassMenu(trigger = { pill(false) }, presented = presented, label = label, modifier = modifier) {
      for (item in items) {
        val option = itemValue(item)
        Item(itemLabel(item), checked = option == value, disabled = itemDisabled(item), onPress = { selection.set(option) })
      }
    }
    return
  }
  // The menu is placed against this box: the control's.
  Box(modifier) {
  pill(true)
  // A short list is a menu under the control (Apple's picker in menu mode): the current choice checked, grown out of the
  // control, closed by Back or a press outside. A long list is a sheet to scroll.
  if (menuStyle != MenuStyle.sheet && items.size <= AnchoredMenuGeometry.LONG) {
    AnchoredMenu(open = open && enabled, onOpenChange = setOpen, label = label) {
      Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(MenuGeometry.rowGap)) {
        for (item in items) SelectRow(item, itemValue, itemLabel, value, geometry.font, enabled && !itemDisabled(item)) {
          setOpen(false)
          selection.set(it)
        }
      }
    }
  } else {
    BloomSheet(maxWidth = SheetGeometry.pickerWidth, open = open && enabled, onOpenChange = setOpen, label = label) {
      Text(label, font = Font.title2Semibold, modifier = Modifier.padding(vertical = 8.dp))
      LazyColumn(
        modifier = Modifier.selectableGroup(),
        verticalArrangement = Arrangement.spacedBy(MenuGeometry.rowGap),
      ) {
        items(items, key = { itemValue(it).toString() }) { item ->
          SelectRow(item, itemValue, itemLabel, value, geometry.font, enabled && !itemDisabled(item)) {
            setOpen(false)
            selection.set(it)
          }
        }
      }
    }
  }
  }
}

/** One choice of a select: its label, a check when it is the current one. */
@Composable @androidx.compose.ui.UiComposable
private fun <T, V> SelectRow(
  item: T,
  itemValue: (T) -> V,
  itemLabel: (T) -> String,
  value: V,
  font: TextStyle,
  enabled: Boolean,
  choose: (V) -> Unit,
) {
  val option = itemValue(item)
  val chosen = option == value
  Row(
    Modifier.fillMaxWidth()
      .clip(RoundedCornerShape(MenuGeometry.corner))
      .background(if (chosen) Colors.surface else Color.Transparent)
      .selectable(selected = chosen, enabled = enabled, role = Role.RadioButton) { choose(option) }
      .heightIn(min = MenuGeometry.rowHeight)
      .padding(horizontal = MenuGeometry.rowInset, vertical = MenuGeometry.rowBlock),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text(itemLabel(item), font = font, foreground = if (enabled) null else Colors.textTertiary, lines = 1, modifier = Modifier.weight(1f))
    if (chosen) Icon(Icons.check, foreground = Colors.muted, modifier = Modifier.size(MenuGeometry.tick))
  }
}

private enum class SelectGeometry(
  val side: Int,
  val block: Int,
  val gap: Int,
  val glyph: Int,
  val font: TextStyle,
) {
  xs(8, 5, 4, 14, Font.caption1Medium),
  sm(10, 6, 6, 16, Font.body2Medium),
  md(12, 7, 8, 18, Font.bodyMedium),
  lg(16, 10, 8, 20, Font.headlineMedium),
}

/** The select family's rounded 16-unit chevron. */
@Composable @androidx.compose.ui.UiComposable
private fun SelectChevron(diameter: Dp, color: Color) {
  Canvas(Modifier.size(diameter)) {
    val unit = size.width / 16f
    val path = Path().apply {
      moveTo(4f * unit, 7f * unit)
      lineTo(7.29289f * unit, 10.2929f * unit)
      cubicTo(7.68342f * unit, 10.6834f * unit, 8.31658f * unit, 10.6834f * unit, 8.70711f * unit, 10.2929f * unit)
      lineTo(12f * unit, 7f * unit)
    }
    drawPath(path, color, style = Stroke(width = 2f * unit, cap = StrokeCap.Round))
  }
}

/**
 * `SettingsValue(text)`: a settings row's value field (Bloom's `SettingsValueField`): 32 tall, 202 wide (it gives way to the row's
 * title), corner 10, 6 in, on the settings palette's tertiary fill (the popover's), its text one line in `body-regular`, 4 from the
 * start, in the foreground or, `muted` (a value not set yet), the secondary text; `icon` a 20 glyph before it in the secondary text.
 * The row it trails owns the press.
 */
@Composable @androidx.compose.ui.UiComposable
fun SettingsValue(
  text: String,
  icon: IconData? = null,
  muted: Boolean = false,
  modifier: Modifier = Modifier,
) {
  Row(
    modifier
      .heightIn(min = 32.dp, max = 32.dp)
      .widthIn(min = 180.dp, max = 202.dp)
      .clip(RoundedCornerShape(10.dp))
      .background(Colors.popover)
      .padding(horizontal = 6.dp),
    horizontalArrangement = Arrangement.spacedBy(2.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (icon != null) GlyphOf(icon, 20.dp, Colors.muted)
    BasicText(
      text,
      Modifier.padding(start = 4.dp),
      style = rampStyle(Font.bodyRegular, if (muted) Colors.muted else Colors.foreground),
      maxLines = 1,
      overflow = TextOverflow.Ellipsis,
    )
  }
}
