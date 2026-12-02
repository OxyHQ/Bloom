// BloomUI's menus, the multi-line text field and the error boundary for the kotlin-compose backend
// (ADR 0003), drawn with Compose Foundation (no Material), under Bloom's names.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import so.oxy.bloom.std.Binding

/**
 * A menu section's `.selection(Binding(get:, set:))`: the chosen value, `null` when no row is (as
 * SwiftUI's optional selection), and what choosing a row's tag does.
 */
class MenuSelection<T>(val get: () -> T?, val set: (T) -> Unit)

/** The selection of the section being drawn, which its items check themselves against. */
private val LocalMenuSelection = staticCompositionLocalOf<MenuSelection<Any?>?> { null }

/** Closes the menu a row is drawn in (a row closes it once chosen). */
private val LocalMenuDismiss = staticCompositionLocalOf<() -> Unit> { {} }

/**
 * What pressing a trigger opens (a `Menu`'s rows), for the control its label is. A `Button` there
 * presses as itself and then opens it, as React's `TriggerSlot` composes the child's `onPress` with
 * the trigger's: the button's own press would otherwise take the tap, and the menu never open.
 */
internal val LocalTriggerPress = staticCompositionLocalOf<(() -> Unit)?> { null }

/**
 * `Menu(label) { … }`: the label, which opens its rows in a popup over the screen. The trigger keeps
 * to the start of its stack's cross axis (the top of a row, the leading side of a column), whatever
 * the stack's `.align`, as React Native's trigger does (`TriggerSlot`'s wrapper is
 * `alignSelf: 'flex-start'`); the menu's own `.alignSelf(…)` overrides it.
 */
@Composable
fun Menu(label: @Composable () -> Unit, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  var open by remember { mutableStateOf(false) }
  // Innermost, so a parent-data modifier the caller passes (`.alignSelf`) is applied after it and wins.
  Box(modifier.bloomAlignSelf(SelfAlign.start)) {
    Box(Modifier.clickable { open = true }) {
      CompositionLocalProvider(LocalTriggerPress provides { open = true }) { label() }
    }
    if (open) {
      Popup(onDismissRequest = { open = false }, properties = PopupProperties(focusable = true)) {
        val shape = RoundedCornerShape(Corner.md)
        Column(
          Modifier.widthIn(min = 200.dp).clip(shape).bloomMaterial(shape, Colors.card).padding(vertical = Space.xs),
        ) {
          CompositionLocalProvider(LocalMenuDismiss provides { open = false }) { content() }
        }
      }
    }
  }
}

/** `Section { Item(…) … }.selection(…)`: a group of a menu's rows, choosing one of their tags. */
@Suppress("UNCHECKED_CAST")
@Composable
fun <T> Section(selection: MenuSelection<T>? = null, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  Column(modifier) {
    CompositionLocalProvider(LocalMenuSelection provides (selection as MenuSelection<Any?>?)) { content() }
  }
}

/** `Item("Anyone").tag("anyone")`: a menu's row, checked when its tag is the section's selection. */
@Composable
fun Item(title: String, tag: Any? = null, onPress: (() -> Unit)? = null, modifier: Modifier = Modifier) {
  val selection = LocalMenuSelection.current
  val dismiss = LocalMenuDismiss.current
  val chosen = selection != null && tag != null && selection.get() == tag
  Row(
    modifier
      .fillMaxWidth()
      .heightIn(min = 44.dp)
      .clickable {
        if (selection != null && tag != null) selection.set(tag)
        onPress?.invoke()
        dismiss()
      }
      .padding(horizontal = Space.md),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    BasicText(title, Modifier.weight(1f), style = wholePx(Font.body.copy(color = Colors.foreground)))
    if (chosen) Icon(Icons.check, foreground = Colors.primary) else Spacer(Modifier.size(IconSize.sm.dp))
  }
}

/** `TextEditor($text)`: a text field of several lines, growing with its text. */
@Composable
fun TextEditor(text: Binding<String>, modifier: Modifier = Modifier) {
  val fg = currentForeground
  Box(
    modifier
      .fillMaxWidth()
      .heightIn(min = 88.dp)
      .clip(RoundedCornerShape(Corner.md))
      .background(Colors.mutedFill)
      .padding(horizontal = Space.md, vertical = Space.sm),
  ) {
    BasicTextField(
      value = text.get(),
      onValueChange = { text.set(it) },
      textStyle = wholePx(Font.body.copy(color = fg)),
      modifier = Modifier.fillMaxWidth(),
    )
  }
}

/** What an error boundary's fallback is given: `retry()` draws the content again. */
class ErrorBoundaryContext(val error: Throwable, val retry: () -> Unit)

/** What an error boundary's `onError` is given beside the error. */
class ErrorBoundaryInfo(val componentStack: String = "")

/**
 * `ErrorBoundary { … }.resetKey(k).onError { e, info in … }.fallback { context in … }`. Compose
 * cannot catch an exception thrown while composing (the error boundary of React has no Compose
 * counterpart), so the content is drawn as it is, and a new `resetKey` draws it anew; `onError` and
 * `fallback` are kept for the API.
 */
@Composable
fun ErrorBoundary(
  resetKey: Any? = null,
  onError: ((Throwable, ErrorBoundaryInfo) -> Unit)? = null,
  fallback: (@Composable (ErrorBoundaryContext) -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  androidx.compose.runtime.key(resetKey) { Box(modifier) { content() } }
}
