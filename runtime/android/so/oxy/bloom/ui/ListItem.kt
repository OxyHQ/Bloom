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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** `ListItem.density`: the comfortable row (56) or the compact one (30). */
enum class ListItemDensity { comfortable, compact }

/** `ListItem.supportingLines`' token: `.adaptive` clamps the supporting line at 3, as React Native's row does. */
object ListItemLines {
  const val adaptive = 3L
}

/**
 * `ListItem(title)`: Bloom's list row (`src/list/ListItemBase.tsx`) as React Native draws it on a
 * phone. A row of `prefix` (in a 36 box), the text (the title in `body-medium`, one line, a person's `subtitle` (their handle) in
 * `body-2-regular`, muted, one line, and the `supporting` line in `body-2-regular` in the secondary text, 2 apart) or the caller's
 * `content`, and `trailing`; 10 apart, 10 across and 8 down, at least 56 tall (`compact`: 8 apart,
 * 6 across, `compactPadding` down (a rung of the space scale), 30 tall). The trailing slot is kept when it draws nothing, so
 * its gap stays, as in React. The row is 28 round; a press tints it with the selected fill (the
 * text colour over the surface at 6%, 9% in the dark), as `active` does; `disabled` dims it to
 * half and takes no press. Its name is `title` (or `label`), read as a button when it has a press. `onLongPress` is a hold on the
 * row (a chat's row opens its menu), one gesture with the press: a hold runs it and not the tap.
 */
@Composable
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
  prefix: (@Composable () -> Unit)? = null,
  content: (@Composable () -> Unit)? = null,
  trailing: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val compact = density == ListItemDensity.compact
  val name = label ?: title
  val surface = Colors.surfaceFill
  val selectedFill = mixColors(surface, Colors.foreground, if (LocalDark.current) 0.09f else 0.06f)
  val interaction = remember { MutableInteractionSource() }
  val pressed by interaction.collectIsPressedAsState()
  val shape = RoundedCornerShape(28.dp)
  val pressable = onPress != null || onLongPress != null
  val fill = if (active || (pressed && pressable && !disabled)) selectedFill else Color.Transparent
  var row = modifier
    .fillMaxWidth()
    .heightIn(min = if (compact) 30.dp else 56.dp)
    .alpha(if (disabled) 0.5f else 1f)
    .clip(shape)
    .background(fill)
  row = if (pressable) {
    row.combinedClickable(
      interactionSource = interaction,
      indication = null,
      enabled = !disabled,
      role = Role.Button,
      onLongClick = onLongPress,
      onClick = { onPress?.invoke() },
    )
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
    row.padding(horizontal = if (compact) 6.dp else 10.dp, vertical = if (compact) compactPadding else 8.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(if (compact) 8.dp else 10.dp),
  ) {
    if (prefix != null) {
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
          Text(title, font = Font.body, weight = Weight.medium, foreground = Colors.foreground, lines = 1L)
          if (!subtitle.isNullOrEmpty()) {
            Text(subtitle, font = Font.body2, weight = Weight.regular, foreground = Colors.muted, lines = 1L)
          }
          if (supporting != null) {
            Text(supporting, font = Font.body2, weight = Weight.regular, foreground = Colors.muted, lines = supportingLines)
          }
        }
      }
    }
    if (trailing != null) Box { trailing() }
  }
}
