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
import androidx.compose.foundation.layout.width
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
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics

/**
 * A menu section's `.selection(Binding(get:, set:))`: the chosen value, `null` when no row is (as
 * SwiftUI's optional selection), and what choosing a row's tag does.
 */
class MenuSelection<T>(val get: () -> T?, val set: (T) -> Unit)

/** The selection of the section being drawn, which its items check themselves against. */
private val LocalMenuSelection = staticCompositionLocalOf<MenuSelection<Any?>?> { null }

/** Closes the menu a row is drawn in (a row closes it once chosen). */
private val LocalMenuDismiss = staticCompositionLocalOf<() -> Unit> { {} }

/** `Menu(…).menuStyle(…)`: the platform's menu, or Bloom's own dropdown on every platform. */
enum class MenuStyle { platform, dropdown }

/**
 * What pressing a trigger opens (a `Menu`'s rows), for the control its label is. A `Button` there
 * presses as itself and then opens it, as React's `TriggerSlot` composes the child's `onPress` with
 * the trigger's: the button's own press would otherwise take the tap, and the menu never open.
 */
internal val LocalTriggerPress = staticCompositionLocalOf<(() -> Unit)?> { null }

/**
 * `Menu(trigger) { … }`: the trigger, which opens its rows in a popup over the screen, drawn as
 * Bloom's dropdown under a finger (`resolveMenuDensity` at `md`, touch): a 16-round panel of the
 * card material with 8 of padding, at least 266 wide, its rows 2 apart. `.label()` names the menu
 * (the trigger's name too). Android's platform menu is Bloom's dropdown where the lens engine's
 * glass menu cannot run, as here, so `.menuStyle()` draws the same. The trigger keeps to the start
 * of its stack's cross axis (the top of a row, the leading side of a column), whatever the stack's
 * `.align`, as React Native's trigger does (`TriggerSlot`'s wrapper is `alignSelf: 'flex-start'`);
 * the menu's own `.alignSelf(…)` overrides it.
 */
@Composable
fun Menu(
  trigger: @Composable () -> Unit,
  menuStyle: MenuStyle = MenuStyle.platform,
  label: String? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  var open by remember { mutableStateOf(false) }
  // Innermost, so a parent-data modifier the caller passes (`.alignSelf`) is applied after it and wins.
  Box(modifier.bloomAlignSelf(SelfAlign.start)) {
    Box(
      Modifier.clickable { open = true }.semantics {
        role = Role.Button
        if (label != null) contentDescription = label
      },
    ) {
      CompositionLocalProvider(LocalTriggerPress provides { open = true }) { trigger() }
    }
    if (open) {
      val density = androidx.compose.ui.platform.LocalDensity.current
      val position = remember(density) {
        with(density) { MenuBelowTrigger(gap = 4.dp.roundToPx(), gutter = 8.dp.roundToPx()) }
      }
      Popup(
        popupPositionProvider = position,
        onDismissRequest = { open = false },
        properties = PopupProperties(focusable = true),
      ) {
        val shape = RoundedCornerShape(16.dp)
        Column(
          Modifier
            .widthIn(min = 266.dp)
            .width(androidx.compose.foundation.layout.IntrinsicSize.Max)
            .clip(shape)
            .bloomMaterial(shape, Colors.card)
            .padding(8.dp)
            .semantics { if (label != null) contentDescription = label },
          verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
          CompositionLocalProvider(LocalMenuDismiss provides { open = false }) { content() }
        }
      }
    }
  }
}

/**
 * Where Bloom's dropdown opens (`PopupPanel`'s `side: bottom`, `align: start`): 4 under its trigger,
 * at its start, inside the window's 8 gutter; above the trigger when it has no room below.
 */
private class MenuBelowTrigger(private val gap: Int, private val gutter: Int) :
  androidx.compose.ui.window.PopupPositionProvider {
  override fun calculatePosition(
    anchorBounds: androidx.compose.ui.unit.IntRect,
    windowSize: androidx.compose.ui.unit.IntSize,
    layoutDirection: androidx.compose.ui.unit.LayoutDirection,
    popupContentSize: androidx.compose.ui.unit.IntSize,
  ): androidx.compose.ui.unit.IntOffset {
    val start = if (layoutDirection == androidx.compose.ui.unit.LayoutDirection.Ltr) {
      anchorBounds.left
    } else {
      anchorBounds.right - popupContentSize.width
    }
    val x = start.coerceIn(gutter, maxOf(gutter, windowSize.width - gutter - popupContentSize.width))
    val below = anchorBounds.bottom + gap
    val y = if (below + popupContentSize.height <= windowSize.height - gutter) {
      below
    } else {
      maxOf(gutter, anchorBounds.top - gap - popupContentSize.height)
    }
    return androidx.compose.ui.unit.IntOffset(x, y)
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

/**
 * `Item("Share").icon(.upload2).onPress { … }`: a menu's row (Bloom's dropdown row under a finger:
 * 44 tall, 8 across and 4 down, 10 round), its glyph first (20, in the quiet ink, the error's when
 * `.destructive()`; `.iconSize()`, `.iconForeground()` over them) 8 before its label in the body
 * type; checked when its tag is the section's selection. A press runs it and closes the menu;
 * `.disabled()` rows take none and are quiet.
 */
@Composable
fun Item(
  title: String,
  tag: Any? = null,
  onPress: (() -> Unit)? = null,
  icon: IconData? = null,
  iconSize: IconSize = IconSize.md,
  iconForeground: Color? = null,
  destructive: Boolean = false,
  disabled: Boolean = false,
  modifier: Modifier = Modifier,
) {
  val selection = LocalMenuSelection.current
  val dismiss = LocalMenuDismiss.current
  val chosen = selection != null && tag != null && selection.get() == tag
  val ink = when {
    disabled -> Colors.muted
    destructive -> Colors.errorText
    else -> Colors.foreground
  }
  Row(
    modifier
      .fillMaxWidth()
      .heightIn(min = 44.dp)
      .clip(RoundedCornerShape(10.dp))
      .clickable(enabled = !disabled) {
        if (selection != null && tag != null) selection.set(tag)
        onPress?.invoke()
        dismiss()
      }
      .padding(horizontal = 8.dp, vertical = 4.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    if (icon != null) {
      Icon(icon, iconSize, iconForeground ?: if (destructive) Colors.errorText else Colors.muted)
    }
    BasicText(title, Modifier.weight(1f), style = Font.body.copy(color = ink, fontFamily = BloomFonts.sans()))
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
      textStyle = Font.body.copy(color = fg),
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
