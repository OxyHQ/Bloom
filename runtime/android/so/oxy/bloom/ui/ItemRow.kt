package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** `Row.density`: the row's content density (`DENSITY` of `src/item/Item.tsx`). */
enum class RowDensity { comfortable, compact }

/** One size of `ITEM_GEOMETRY` (`src/appearance/control-geometry.ts`). */
private class ItemGeometry(val height: Dp, val paddingHorizontal: Dp, val paddingVertical: Dp, val gap: Dp)

private fun itemGeometry(size: ControlSize) = when (size) {
  ControlSize.xs -> ItemGeometry(28.dp, 8.dp, 6.dp, 6.dp)
  ControlSize.sm -> ItemGeometry(32.dp, 10.dp, 7.dp, 8.dp)
  ControlSize.md -> ItemGeometry(36.dp, 12.dp, 8.dp, 8.dp)
  ControlSize.lg, ControlSize.xl -> ItemGeometry(44.dp, 16.dp, 11.dp, 12.dp)
}

/** The title's type by size (`CONTROL_LABEL_TYPE`). */
private fun itemTitleFont(size: ControlSize) = when (size) {
  ControlSize.xs -> Font.caption1Regular
  ControlSize.sm -> Font.body2Regular
  ControlSize.md -> Font.bodyRegular
  ControlSize.lg, ControlSize.xl -> Font.headlineRegular
}

/**
 * `Row(title)`: Bloom's `Item` (`src/item/Item.tsx`), the list row of pickers and sheets, as React
 * Native draws it on a phone. `leadingView`, the title (the size's control label type, one line;
 * `.lines(0)` any number) over the subtitle (13 on 16.9, the secondary text, two lines), then
 * `trailing`, each slot centred; across by the size's `ITEM_GEOMETRY` (md: 12 across, 8 down, 8
 * apart, 36 tall), or by `.density` (comfortable 10 down and 44 tall, compact 6 and 36). A row with
 * a press is at least 44 tall (a touch target). It is 8 round; `active` and `selected` fill it with
 * the surface (`primaryLight`, `backgroundSecondary`), `highlighted` with the muted fill
 * (`contrast50`). `destructive` paints the title in the error colour. Pressed it is at 0.6
 * presence, disabled at 0.5, and a disabled row takes no press. Its name is its title. React
 * Native's Android ripple (in the border colour) is not drawn: the runtime has no Material.
 */
@Composable @androidx.compose.ui.UiComposable
fun ItemRow(
  title: String? = null,
  subtitle: String? = null,
  size: ControlSize = ControlSize.md,
  density: RowDensity? = null,
  lines: Long = 1L,
  disabled: Boolean = false,
  destructive: Boolean = false,
  selected: Boolean? = null,
  active: Boolean = false,
  highlighted: Boolean = false,
  onPress: (() -> Unit)? = null,
  // `.onLongPress { }`: a hold runs it and not the press.
  onLongPress: (() -> Unit)? = null,
  leadingView: (@Composable () -> Unit)? = null,
  trailing: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val geometry = itemGeometry(size)
  val (paddingVertical, minHeight) = when (density) {
    RowDensity.comfortable -> 10.dp to 44.dp
    RowDensity.compact -> 6.dp to 36.dp
    null -> geometry.paddingVertical to geometry.height
  }
  val interaction = remember { MutableInteractionSource() }
  val pressed by interaction.collectIsPressedAsState()
  val presence = when {
    disabled -> 0.5f
    pressed && (onPress != null || onLongPress != null) -> 0.6f
    else -> 1f
  }
  val fill = when {
    active -> Colors.surface
    selected == true -> Colors.surface
    highlighted -> Colors.mutedFill
    else -> null
  }
  val shape = RoundedCornerShape(8.dp)
  var row = modifier.alpha(presence)
  row = if (onPress != null || onLongPress != null) {
    row.bloomNodePress(onPress, onLongPress, enabled = !disabled, interactionSource = interaction, role = Role.Button)
      .semantics {
        if (title != null) contentDescription = title
        if (selected != null) this.selected = selected
      }
  } else {
    row.semantics {
      if (title != null) contentDescription = title
      if (selected != null) this.selected = selected
      if (disabled) disabled()
    }
  }
  var box = Modifier
    .fillMaxWidth()
    .heightIn(min = if (onPress != null) maxOf(44.dp, minHeight) else minHeight)
    .clip(shape)
  if (fill != null) box = box.background(fill)
  androidx.compose.foundation.layout.Row(
    row.then(box).padding(horizontal = geometry.paddingHorizontal, vertical = paddingVertical),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(geometry.gap),
  ) {
    if (leadingView != null) Box(contentAlignment = Alignment.Center) { leadingView() }
    Column(Modifier.weight(1f)) {
      if (title != null) {
        Text(
          title,
          font = itemTitleFont(size),
          foreground = if (destructive) Colors.error else Colors.foreground,
          lines = if (lines == 0L) null else lines,
        )
      }
      if (subtitle != null) {
        Text(
          subtitle,
          font = Font.bodyRegular.copy(fontSize = 13.sp, lineHeight = 16.9.sp),
          foreground = Colors.muted,
          lines = 2L,
        )
      }
    }
    if (trailing != null) Box(contentAlignment = Alignment.Center) { trailing() }
  }
}
