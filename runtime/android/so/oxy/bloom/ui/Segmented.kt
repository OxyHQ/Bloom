// `Segmented($value, Option(a, "A"), Option(b, "B"))` on Android, as the DOM's `segmented.ts`: a ButtonGroup of Buttons (ADR 0015), one
// Button an option, the chosen one `pressed` (it stands on the group's selected fill). `plain` draws no island. Each option is a radio for
// TalkBack; with `.tabs()` (the control switches what is shown below it) the group is announced as tabs and each option as a tab, as the
// DOM's `role="tablist"` and `role="tab"`. Its sizes are the group's control size.
package so.oxy.bloom.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selectableGroup
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

enum class SegmentedStyle { solid, plain }

private class SegmentedScope(val selection: Binding<Any?>, val tabs: Boolean)

private val LocalSegmented = staticCompositionLocalOf<SegmentedScope?> { null }

/**
 * The control: its options in a ButtonGroup, the one whose value [selection] holds chosen. The options are its arguments
 * (`Segmented($x, Option(…), Option(…))`) or its trailing builder's views ([content], `Segmented($x) { Option(…) … }`), in order.
 * [tabs] (`.tabs()`): it switches what is shown below it, so TalkBack hears a group of tabs, not a choice; it draws the same.
 */
@Suppress("UNCHECKED_CAST", "UNUSED_PARAMETER")
@Composable @androidx.compose.ui.UiComposable
fun <T> Segmented(
  selection: Binding<T>,
  vararg options: @Composable () -> Unit,
  size: ControlSize = ControlSize.md,
  style: SegmentedStyle = SegmentedStyle.solid,
  tabs: Boolean = false,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val group = if (tabs) modifier.semantics { selectableGroup() } else modifier
  CompositionLocalProvider(LocalSegmented provides SegmentedScope(selection as Binding<Any?>, tabs)) {
    val segments: @Composable () -> Unit = {
      options.forEach { it() }
      content?.invoke()
    }
    if (style == SegmentedStyle.plain) {
      CompositionLocalProvider(LocalButtonGroup provides true) {
        Row(group, horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) { segments() }
      }
    } else {
      ButtonGroup(group, distribute = true) { segments() }
    }
  }
}

/**
 * One choice of the control it is in: its [label], chosen while the selection holds [value], a Button of the group. [leadingView] is drawn
 * before the label (the kit's item takes any children: a glyph); [iconOnly] draws it alone, the label then the segment's name for TalkBack.
 * A [disabled] one is faded and chooses nothing. In a `Picker` it is the picker's data (its list's row), not drawn here; in a `RadioGroup`
 * it is the group's row (its [description] under the label, its [tint] a swatch's colour: `RadioGroup.kt`). [foreground] is its ink: the
 * segment's label and glyph, the radio row's label.
 */
@Composable @androidx.compose.ui.UiComposable
fun <T> Option(
  value: T,
  label: String,
  modifier: Modifier = Modifier,
  leadingView: (@Composable () -> Unit)? = null,
  iconOnly: Boolean = false,
  disabled: Boolean = false,
  description: String? = null,
  tint: androidx.compose.ui.graphics.Color? = null,
  foreground: androidx.compose.ui.graphics.Color? = null,
) {
  val radio = LocalRadioGroup.current
  if (radio != null) {
    RadioRow(radio, value, label, description, tint, disabled, modifier, foreground)
    return
  }
  val picker = LocalPickerCollector.current
  if (picker != null) {
    LocalPickerPass.current
    picker.options.add(PickerOption(value, label, disabled))
    return
  }
  val scope = LocalSegmented.current ?: return
  val chosen = scope.selection.get() == value
  val alone = iconOnly && leadingView != null
  Button(
    content = {
      val row: @Composable () -> Unit = {
        ButtonRow {
          leadingView?.invoke()
          if (!alone) Text(label, lines = 1)
        }
      }
      if (foreground != null) CompositionLocalProvider(LocalForeground provides foreground, content = row) else row()
    },
    onPress = if (disabled) null else { { scope.selection.set(value) } },
    style = ButtonStyle.plain,
    pressed = chosen,
    label = if (alone) label else null,
    iconOnly = alone,
    modifier = modifier
      .semantics {
        role = if (scope.tabs) Role.Tab else Role.RadioButton
        selected = chosen
      }
      .then(if (disabled) Modifier.alpha(0.5f) else Modifier),
  )
}
