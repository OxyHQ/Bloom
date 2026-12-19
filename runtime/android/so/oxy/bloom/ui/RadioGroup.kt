// `RadioGroup($choice) { Option(a, "A") … }` on Android, as the DOM's `forms.ts` draws it: one choice of its options, 8 apart.
//
//   default  a column of rows: the radio mark in a box of the label's line height (centred on its first line), 8 before the label
//            (medium) over its description (regular, muted), 2 apart
//   card     each option a card (a 10 corner, a hairline, the card fill, 12 above and below, 16 before, 20 after): the label and the
//            description on one line each at the start, the mark at the end; the whole card chooses
//   chip     a wrapping row of outlined pills (xs 32, sm 36, md 40, lg 44 tall; 14 across, 10 at xs), the chosen one outlined in the text's
//            ink; the label alone (13/18 at xs and sm)
//   swatch   a wrapping row of discs in each option's `.tint` (xs 16, sm 18, md 22, lg 26), the chosen one with a white centre dot (6, 6,
//            8, 10); the label is its name
//
// The size sets the type (xs 12/16, sm 13/18, md 14/20, lg 16/22). A disabled option (or the group) is at half opacity and chooses
// nothing. The group is a radio group to TalkBack; each option a radio button, selected while the binding holds its value.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import so.oxy.bloom.std.Binding

enum class RadioStyle { default, card, chip, swatch }

/** What a `RadioGroup` hands its options: the choice, how they are drawn, and whether the whole group is off. */
internal class RadioGroupScope(val selection: Binding<Any?>, val style: RadioStyle, val size: ControlSize, val disabled: Boolean)

internal val LocalRadioGroup = staticCompositionLocalOf<RadioGroupScope?> { null }

/** The label's size and line for a group's size (the description takes the same, but at `lg`, 14/20). */
internal fun radioType(size: ControlSize): Pair<Int, Int> = when (size) {
  ControlSize.xs -> 12 to 16
  ControlSize.sm -> 13 to 18
  ControlSize.lg, ControlSize.xl -> 16 to 22
  ControlSize.md -> 14 to 20
}

/** A chip's height for a group's size. */
internal fun radioChipHeight(size: ControlSize): Dp = when (size) {
  ControlSize.xs -> 32.dp
  ControlSize.sm -> 36.dp
  ControlSize.lg, ControlSize.xl -> 44.dp
  ControlSize.md -> 40.dp
}

/** A swatch's disc and its centre dot for a group's size. */
internal fun radioSwatch(size: ControlSize): Pair<Dp, Dp> = when (size) {
  ControlSize.xs -> 16.dp to 6.dp
  ControlSize.sm -> 18.dp to 6.dp
  ControlSize.lg, ControlSize.xl -> 26.dp to 10.dp
  ControlSize.md -> 22.dp to 8.dp
}

@OptIn(ExperimentalLayoutApi::class)
@Composable @androidx.compose.ui.UiComposable
fun <T> RadioGroup(
  selection: Binding<T>,
  vararg options: @Composable () -> Unit,
  style: RadioStyle = RadioStyle.default,
  size: ControlSize = ControlSize.md,
  @Suppress("UNUSED_PARAMETER") tint: Tone? = null,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  @Suppress("UNCHECKED_CAST")
  val scope = RadioGroupScope(selection as Binding<Any?>, style, size, disabled)
  CompositionLocalProvider(LocalRadioGroup provides scope) {
    val all: @Composable () -> Unit = {
      options.forEach { it() }
      content?.invoke()
    }
    if (style == RadioStyle.chip || style == RadioStyle.swatch) {
      FlowRow(
        modifier.selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
      ) { all() }
    } else {
      Column(modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) { all() }
    }
  }
}

/** One option of a radio group, drawn in the group's style; [foreground] is its label's ink (`Option(…).foreground(…)`). */
@Composable @androidx.compose.ui.UiComposable
internal fun RadioRow(
  scope: RadioGroupScope,
  value: Any?,
  label: String,
  description: String?,
  tint: Color?,
  disabled: Boolean,
  modifier: Modifier,
  foreground: Color? = null,
) {
  val chosen = scope.selection.get() == value
  val off = disabled || scope.disabled
  val (labelSize, line) = radioType(scope.size)
  val press = modifier
    .selectable(selected = chosen, enabled = !off, role = Role.RadioButton) { scope.selection.set(value) }
    .then(if (off) Modifier.alpha(0.5f) else Modifier)
  val labelType = TextStyle(fontSize = labelSize.sp, lineHeight = line.sp)
  val described = description?.takeIf { it.isNotEmpty() }
  when (scope.style) {
    RadioStyle.default -> Row(press, horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
      Box(Modifier.height(line.dp), contentAlignment = Alignment.Center) { RadioIndicator(chosen, scope.size, off) }
      Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(label, font = labelType, weight = FontWeight.Medium, foreground = foreground ?: Colors.foreground)
        if (described != null) Text(described, font = labelType, foreground = Colors.muted)
      }
    }
    RadioStyle.card -> {
      val shape = RoundedCornerShape(10.dp)
      Row(
        press
          .fillMaxWidth()
          .background(Colors.card, shape)
          .border(1.dp, Colors.border, shape)
          .padding(start = 16.dp, end = 20.dp, top = 12.dp, bottom = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
          Text(label, font = labelType, weight = FontWeight.Medium, foreground = foreground ?: Colors.foreground, lines = 1)
          if (described != null) Text(described, font = labelType, foreground = Colors.muted, lines = 1)
        }
        RadioIndicator(chosen, scope.size, off)
      }
    }
    RadioStyle.chip -> {
      val small = scope.size == ControlSize.xs || scope.size == ControlSize.sm
      val height = radioChipHeight(scope.size)
      Box(
        press
          .heightIn(min = height)
          .widthIn(min = height)
          .border(1.dp, if (chosen) Colors.foreground else Colors.border, CircleShape)
          .padding(horizontal = if (scope.size == ControlSize.xs) 10.dp else 14.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
      ) {
        Text(
          label,
          font = if (small) TextStyle(fontSize = 13.sp, lineHeight = 18.sp) else labelType,
          weight = FontWeight.Medium,
          foreground = foreground ?: Colors.foreground,
          lines = 1,
        )
      }
    }
    RadioStyle.swatch -> {
      val (disc, dot) = radioSwatch(scope.size)
      Box(
        press
          .semantics { contentDescription = label }
          .size(disc)
          .background(tint ?: Colors.foreground, CircleShape),
        contentAlignment = Alignment.Center,
      ) {
        if (chosen) Box(Modifier.size(dot).background(Colors.white, CircleShape))
      }
    }
  }
}
