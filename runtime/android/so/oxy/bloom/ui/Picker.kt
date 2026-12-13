// `Picker($selection, Option(value, label)…)` on Android, as the DOM's `forms.ts` draws it (Bloom's `Select`): a pill that shows the
// chosen option's label, the placeholder (in the quiet ink) while none is, and opens its list. The pill and the list are the select
// family's own, [SettingsSelect]'s (one base: the menu under the control, the glass menu where the device draws it, the sheet for a
// long list), at the picker's four heights (`xs` 28, `sm` 32, `md` 36, `lg` 44; 44 under a finger). A disabled option is faded and
// chooses nothing; `.presented($open)` is whether the list is open, both ways; `.disabled()` takes the pill's press away.
package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import so.oxy.bloom.std.Binding

/** One choice of a picker, as its `Option` gave it. */
data class PickerOption(val value: Any?, val label: String, val disabled: Boolean)

/** The options of the picker being composed, in order: an `Option` inside a picker is data, not drawn. */
internal class PickerCollector {
  val options = ArrayList<PickerOption>()
}

internal val LocalPickerCollector = staticCompositionLocalOf<PickerCollector?> { null }

/**
 * The number of the pass reading a picker's options: an option whose arguments are unchanged would be skipped when the picker
 * composes again, so each reads this, which is new on every pass, and registers again (the glass menu's `LocalMenuPass`).
 */
internal val LocalPickerPass = compositionLocalOf { 0 }

/**
 * The select: the options given as views (`Picker($x, Option(…), Option(…))`) or as a builder (`Picker($x) { for … { Option(…) } }`).
 * `label` names it for TalkBack (the placeholder when it has none).
 */
@Suppress("UNCHECKED_CAST")
@Composable @androidx.compose.ui.UiComposable
fun <T> Picker(
  selection: Binding<T>,
  vararg options: @Composable () -> Unit,
  placeholder: String? = null,
  size: ControlSize = ControlSize.md,
  presented: Binding<Boolean>? = null,
  disabled: Boolean = false,
  label: String? = null,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  // The options, read in this composition before the pill is drawn: the chosen label is right from the first frame.
  val collector = PickerCollector()
  val passes = remember { intArrayOf(0) }
  CompositionLocalProvider(LocalPickerCollector provides collector, LocalPickerPass provides ++passes[0]) {
    for (option in options) option()
    content?.invoke()
  }
  val items = collector.options.toList()
  SettingsSelect(
    label = label ?: placeholder ?: "",
    selection = selection as Binding<Any?>,
    items = items,
    itemValue = { it.value },
    itemLabel = { it.label },
    compact = false,
    size = size,
    disabled = disabled,
    placeholder = placeholder ?: "",
    itemDisabled = { it.disabled },
    presented = presented,
    modifier = modifier,
  )
}
