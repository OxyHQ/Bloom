// `Segmented($value, Option(a, "A"), Option(b, "B"))` on Android: the kit's `SegmentedControl` (`src/segmented-control/
// SegmentedControl.tsx`), as the DOM's `segmented.ts` draws it. A full-pill track (`backgroundSecondary`, 4 of padding, 2 between
// the segments), the chosen segment on the card's colour (its fill fading over 200 ms); a chosen label medium in the text's colour,
// the others regular in the secondary text. `plain` draws neither track nor fill. Each option is a radio for TalkBack.
//
//              xs         sm       md       lg
//   segment h  16         24       28       36
//   padding-x  6          8        10       12
//   text       12/16      13/18    14/20    14/20
package so.oxy.bloom.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import so.oxy.bloom.std.Binding

enum class SegmentedStyle { solid, plain }

/** A segment's height and sides, and its label's size and line, per rung (`GEOMETRY`). */
private fun segmentGeometry(size: ControlSize) = when (size) {
  ControlSize.xs -> SegmentRung(16, 6, 12, 16)
  ControlSize.sm -> SegmentRung(24, 8, 13, 18)
  ControlSize.md -> SegmentRung(28, 10, 14, 20)
  ControlSize.lg, ControlSize.xl -> SegmentRung(36, 12, 14, 20)
}

private data class SegmentRung(val height: Int, val padding: Int, val font: Int, val line: Int)

private class SegmentedScope(val selection: Binding<Any?>, val rung: SegmentRung, val plain: Boolean)

private val LocalSegmented = staticCompositionLocalOf<SegmentedScope?> { null }

/**
 * The control: its options in a row on the track, the one whose value [selection] holds chosen. The options are its arguments
 * (`Segmented($x, Option(…), Option(…))`) or its trailing builder's views ([content], `Segmented($x) { Option(…) … }`), in order.
 */
@Suppress("UNCHECKED_CAST")
@Composable
fun <T> Segmented(
  selection: Binding<T>,
  vararg options: @Composable () -> Unit,
  size: ControlSize = ControlSize.md,
  style: SegmentedStyle = SegmentedStyle.solid,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val plain = style == SegmentedStyle.plain
  val track = if (plain) modifier else modifier.clip(CircleShape).background(Colors.mutedFill).padding(4.dp)
  CompositionLocalProvider(LocalSegmented provides SegmentedScope(selection as Binding<Any?>, segmentGeometry(size), plain)) {
    Row(track, horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
      options.forEach { it() }
      content?.invoke()
    }
  }
}

/**
 * One choice of the control it is in: its [label], chosen while the selection holds [value]. [leadingView] is drawn before the label
 * (the kit's item takes any children: a glyph); [iconOnly] draws it alone, the label then the segment's name for TalkBack. A
 * [disabled] one is faded and chooses nothing. In a `Picker` it is the picker's data (its list's row), not drawn here.
 */
@Composable
fun <T> Option(
  value: T,
  label: String,
  modifier: Modifier = Modifier,
  leadingView: (@Composable () -> Unit)? = null,
  iconOnly: Boolean = false,
  disabled: Boolean = false,
) {
  val picker = LocalPickerCollector.current
  if (picker != null) {
    LocalPickerPass.current
    picker.options.add(PickerOption(value, label, disabled))
    return
  }
  val scope = LocalSegmented.current ?: return
  val chosen = scope.selection.get() == value
  val fill by animateColorAsState(if (chosen && !scope.plain) Colors.card else Color.Transparent, tween(200), label = "segment")
  Box(
    modifier
      .height(scope.rung.height.dp)
      .clip(CircleShape)
      .background(fill)
      .selectable(selected = chosen, enabled = !disabled, role = Role.RadioButton) { scope.selection.set(value) }
      .then(if (disabled) Modifier.alpha(0.5f) else Modifier)
      .then(if (iconOnly && leadingView != null) Modifier.semantics { contentDescription = label } else Modifier)
      .padding(horizontal = scope.rung.padding.dp),
    contentAlignment = Alignment.Center,
  ) {
    val color = if (chosen) Colors.foreground else Colors.muted
    Row(verticalAlignment = Alignment.CenterVertically) {
      if (leadingView != null) {
        CompositionLocalProvider(LocalForeground provides color) { leadingView() }
      }
      if (!(iconOnly && leadingView != null)) {
        BasicText(
          label,
          maxLines = 1,
          style = TextStyle(
            color = color,
            fontSize = scope.rung.font.sp,
            lineHeight = scope.rung.line.sp,
            fontWeight = if (chosen) FontWeight.Medium else FontWeight.Normal,
          ),
        )
      }
    }
  }
}
