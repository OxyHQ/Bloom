package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

/** `ListItem.density`: the comfortable row (56) or the compact one (30). */
enum class ListItemDensity { comfortable, compact, spacious }

/** `ListItem.supportingLines`' token: `.adaptive` clamps the supporting line at 3, as React Native's row does. */
object ListItemLines {
  const val adaptive = 3L
}

/**
 * `ListItem(title)`: Bloom's list row (`src/list/ListItemBase.tsx`) as React Native draws it on a
 * phone. A row of `prefix` (in a 36 box), the text (the title in `body-medium`, one line, a person's `subtitle` (their handle) in
 * `body-2-regular`, muted, one line, and the `supporting` line in `body-2-regular` in the secondary text, 2 apart) or the caller's
 * `content`, and `trailing`; 10 apart, 10 across and 8 down, at least 56 tall (`compact`: 8 apart,
 * 6 across, `compactPadding` down (a rung of the space scale), 30 tall). A spacious row is at least 72 tall, with 12 across and 12 between slots.
 * The trailing slot is kept when it draws nothing, so
 * its gap stays, as in React. The row is 28 round (20 when spacious); a press tints it with the selected fill (the
 * text colour over the surface at 6%, 9% in the dark), as `active` does; `disabled` dims it to
 * half and takes no press. Its name is `title` (or `label`), read as a button when it has a press. `onLongPress` is a hold on the
 * row (a chat's row opens its menu), one gesture with the press: a hold runs it and not the tap.
 *
 * `checkable` (`.checkable($picked)`, the kit's `checked`/`onCheckedChange`): Bloom's checkbox in the leading 36 box. A row with a
 * `prefix` (a person's avatar) shows the prefix until it is checked or the list is `selecting`; then the checkbox in its place. A
 * checked row takes the selected fill. A press of the row toggles it while the list is selecting or when the row has no `onPress`:
 * the row is then the checkbox, named `selectionLabel` (else its name); otherwise the press is the row's own and the box a control
 * of its own beside it, as on the web (`rows.ts`) and in SwiftUI (`ListItem.swift`).
 *
 * `titleView`: a view in the title's place (`ListItem(Text(n.title).weight(.semibold).lines(1))`), as the DOM draws one; the supporting
 * line and the rest are the row's as ever.
 */
@Composable @androidx.compose.ui.UiComposable
fun ListItem(
  title: String = "",
  subtitle: String? = null,
  supporting: String? = null,
  supportingLines: Long = 1L,
  label: String? = null,
  density: ListItemDensity = ListItemDensity.comfortable,
  compactPadding: Dp = 4.dp,
  active: Boolean = false,
  disabled: Boolean = false,
  onPress: (() -> Unit)? = null,
  onLongPress: (() -> Unit)? = null,
  checkable: Binding<Boolean>? = null,
  selecting: Boolean = false,
  selectionLabel: String? = null,
  prefix: (@Composable () -> Unit)? = null,
  content: (@Composable () -> Unit)? = null,
  trailing: (@Composable () -> Unit)? = null,
  titleView: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val compact = density == ListItemDensity.compact
  val spacious = density == ListItemDensity.spacious
  val name = label ?: title
  val surface = Colors.surfaceFill
  val selectedFill = mixColors(surface, Colors.foreground, if (LocalDark.current) 0.09f else 0.06f)
  val interaction = remember { MutableInteractionSource() }
  val pressed by interaction.collectIsPressedAsState()
  val shape = RoundedCornerShape(if (spacious) 20.dp else 28.dp)
  val checked = checkable?.get() == true
  // A press of the row toggles it: a checkable row while the list selects, or one with no press of its own.
  val toggles = checkable != null && (selecting || onPress == null)
  val rowPress: (() -> Unit)? = if (toggles) ({ checkable!!.set(!checked) }) else onPress
  val pressable = rowPress != null || onLongPress != null
  val fill = if (active || checked || (pressed && pressable && !disabled)) selectedFill else Color.Transparent
  var row = modifier
    .fillMaxWidth()
    .heightIn(min = if (compact) 30.dp else if (spacious) 72.dp else 56.dp)
    .alpha(if (disabled) 0.5f else 1f)
    .clip(shape)
    .background(fill)
  row = if (toggles) {
    row.bloomNodePress(rowPress, onLongPress, enabled = !disabled, interactionSource = interaction, role = Role.Checkbox)
      .semantics {
        val said = selectionLabel ?: name
        if (said.isNotEmpty()) contentDescription = said
        toggleableState = if (checked) ToggleableState.On else ToggleableState.Off
      }
  } else if (pressable) {
    row.bloomNodePress(rowPress, onLongPress, enabled = !disabled, interactionSource = interaction, role = Role.Button)
      .semantics {
        if (name.isNotEmpty()) contentDescription = name
        if (active) selected = true
      }
  } else if (label != null && label.isNotEmpty()) {
    row.semantics {
      contentDescription = label
      if (disabled) disabled()
    }
  } else row
  Row(
    row.padding(horizontal = if (compact) 6.dp else if (spacious) 12.dp else 10.dp, vertical = if (compact) compactPadding else if (spacious) 10.dp else 8.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(if (compact) 8.dp else if (spacious) 12.dp else 10.dp),
  ) {
    if (checkable != null) {
      Box(Modifier.defaultMinSize(minWidth = 36.dp, minHeight = 36.dp), contentAlignment = Alignment.Center) {
        if (prefix == null || checked || selecting) {
          // The row is the control while a press toggles it: its box is drawn, never a second node for TalkBack.
          Box(if (toggles) Modifier.clearAndSetSemantics {} else Modifier) {
            Checkbox(checkable, disabled = disabled, accessibilityName = selectionLabel ?: name)
          }
        } else {
          prefix()
        }
      }
    } else if (prefix != null) {
      Box(
        if (compact) Modifier else Modifier.defaultMinSize(minWidth = 36.dp, minHeight = 36.dp),
        contentAlignment = Alignment.Center,
      ) { prefix() }
    }
    Box(Modifier.weight(1f)) {
      if (content != null) {
        content()
      } else {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
          if (titleView != null) titleView() else Text(title, font = if (spacious) Font.headline else Font.body, weight = if (spacious) Weight.semibold else Weight.medium, foreground = Colors.foreground, lines = 1L)
          if (!subtitle.isNullOrEmpty()) {
            Text(subtitle, font = if (spacious) Font.body else Font.body2, weight = Weight.regular, foreground = Colors.muted, lines = 1L)
          }
          if (supporting != null) {
            Text(supporting, font = if (spacious) Font.body else Font.body2, weight = Weight.regular, foreground = Colors.muted, lines = supportingLines)
          }
        }
      }
    }
    if (trailing != null) Box { trailing() }
  }
}
