// `.keyboardShortcut("k", .command)` on Android, for a physical keyboard: a key that presses the view, as the DOM's does
// (`runtime/web/src/shortcuts.ts`).
//
// ```swift
// Button("Search") { palette = true }.keyboardShortcut("k", .command, .textFields)
// ```
//
// The compiler emits `BloomShortcut(key, command =, control =, option =, shift =, global =, textFields =) { press }` beside the
// view. It registers while the view is composed and lets go when it leaves, so nothing is removed by hand. The generated
// `MainActivity` hands every key to `BloomInput.key` (`Screensaver.kt`), and so to [BloomShortcuts.dispatch], before the views see it:
//
// - **The key.** A character (`"k"`, `","`, `"/"`) is the key's own, whatever the layout's shift state: it is read as the character
//   the key types with no modifier held; a named key is `"escape"`, `"enter"`, `"up"`, `"down"`, `"left"`, `"right"`, `"tab"`,
//   `"space"`, `"home"`, `"end"`, `"pageup"`, `"pagedown"`, `"delete"` or `"backspace"`.
// - **The modifiers.** `.command` is Ctrl or Meta (the keys of a keyboard attached to a phone or tablet have no Cmd), `.control` Ctrl,
//   `.option` Alt, `.shift` Shift. They are held exactly: a shortcut with `.command` does not fire with `.command` and Shift.
// - **Text fields.** A key typed while a text field has the keyboard (the input method accepts text) is the field's, unless the
//   shortcut says `.textFields`.
// - **`.global`** is accepted and changes nothing here: Android has no modal that keeps the page under it from the keys (a dialog is its
//   own window and gets its keys before the activity, so a shortcut does not reach it).
// - **`.scoped`** fires only while the focus is inside the view (a find bar's Enter and Shift+Enter): the view's own
//   `Modifier.bloomScopedShortcut`, registered while it is composed and enabled while the focus is in it.
// - **A chord in the key's text** (`"Shift+Enter"`, `"Mod+K"`) is split by the compiler into its key and its flags (`Mod` is `.command`).
// - One press per key down: a held key does not repeat it.
// - **The D-pad.** A remote's arrows and centre (a key from a D-pad, `InputDevice.SOURCE_DPAD`) with no modifier are the focus's, never a
//   shortcut: on a TV they move between views and press the one in focus (`docs/tv.mdx` §2). A keyboard's arrows are still shortcuts.
package so.oxy.bloom.ui

import android.app.Activity
import android.content.Context
import android.view.KeyEvent
import android.view.inputmethod.InputMethodManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.onFocusChanged

/** One shortcut the screen has drawn. */
class BloomShortcutEntry internal constructor(
  val key: String,
  val command: Boolean,
  val control: Boolean,
  val option: Boolean,
  val shift: Boolean,
  val global: Boolean,
  val textFields: Boolean,
  /** `false` while the view is `.disabled(…)`: the key is then no shortcut of it, and is left to the views. */
  val enabled: () -> Boolean,
  val press: () -> Unit,
)

/** The shortcuts drawn now, the newest tried first. Read and written on the main thread. */
object BloomShortcuts {
  private val entries = ArrayList<BloomShortcutEntry>()

  internal fun register(entry: BloomShortcutEntry): () -> Unit {
    entries.add(entry)
    return { entries.remove(entry) }
  }

  /** How many shortcuts are drawn (a test's view of the registry). */
  val live: Int get() = entries.size

  /** The key a shortcut names an event by: the character it types with no modifier, or the named key's word. */
  internal fun keyOf(event: KeyEvent): String? = when (event.keyCode) {
    KeyEvent.KEYCODE_ESCAPE -> "escape"
    KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> "enter"
    KeyEvent.KEYCODE_DPAD_UP -> "arrowup"
    KeyEvent.KEYCODE_DPAD_DOWN -> "arrowdown"
    KeyEvent.KEYCODE_DPAD_LEFT -> "arrowleft"
    KeyEvent.KEYCODE_DPAD_RIGHT -> "arrowright"
    KeyEvent.KEYCODE_TAB -> "tab"
    KeyEvent.KEYCODE_SPACE -> " "
    KeyEvent.KEYCODE_MOVE_HOME -> "home"
    KeyEvent.KEYCODE_MOVE_END -> "end"
    KeyEvent.KEYCODE_PAGE_UP -> "pageup"
    KeyEvent.KEYCODE_PAGE_DOWN -> "pagedown"
    KeyEvent.KEYCODE_FORWARD_DEL -> "delete"
    KeyEvent.KEYCODE_DEL -> "backspace"
    else -> event.getUnicodeChar(0).takeIf { it > 0 }?.let { String(Character.toChars(it)).lowercase() }
  }

  /** A remote's arrow or centre with no modifier: the focus moves or presses, no shortcut takes it. */
  internal fun isDpadNavigation(event: KeyEvent): Boolean =
    event.isFromSource(android.view.InputDevice.SOURCE_DPAD) && event.hasNoModifiers() && event.keyCode in DPAD_KEYS

  private val DPAD_KEYS = setOf(
    KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT,
    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER,
  )

  /** The word a shortcut's key is written with, as [keyOf] spells it. */
  internal fun normalize(key: String): String = when (key.lowercase()) {
    "esc" -> "escape"
    "return" -> "enter"
    "space" -> " "
    "up" -> "arrowup"
    "down" -> "arrowdown"
    "left" -> "arrowleft"
    "right" -> "arrowright"
    else -> key.lowercase()
  }

  /** Characters that need Shift on the usual layout: a shortcut for one has the shift in its key. */
  private const val SHIFTED = "~!@#$%^&*()_+{}|:\"<>?"

  private fun matches(entry: BloomShortcutEntry, key: String, event: KeyEvent): Boolean {
    if (normalize(entry.key) != key) return false
    val held = event.isCtrlPressed || event.isMetaPressed
    if (held != (entry.command || entry.control)) return false
    if (event.isAltPressed != entry.option) return false
    return event.isShiftPressed == entry.shift || (!entry.shift && entry.key.length == 1 && SHIFTED.contains(entry.key))
  }

  /**
   * Presses the newest shortcut that matches `event`, and says whether one did (the key is then used: the views never see it).
   * Only a key going down, never a repeat.
   */
  fun dispatch(activity: Activity, event: KeyEvent): Boolean {
    if (event.action != KeyEvent.ACTION_DOWN || event.repeatCount != 0 || entries.isEmpty()) return false
    if (isDpadNavigation(event)) return false
    val key = keyOf(event) ?: return false
    val typing by lazy(LazyThreadSafetyMode.NONE) {
      (activity.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager)?.isAcceptingText == true
    }
    for (at in entries.indices.reversed()) {
      val entry = entries[at]
      if (!entry.enabled() || !matches(entry, key, event)) continue
      if (typing && !entry.textFields) continue
      entry.press()
      return true
    }
    return false
  }
}

/**
 * A shortcut of the view drawn beside it: registered while it is composed, with the press it has now.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomShortcut(
  key: String,
  command: Boolean = false,
  control: Boolean = false,
  option: Boolean = false,
  shift: Boolean = false,
  global: Boolean = false,
  textFields: Boolean = false,
  enabled: Boolean = true,
  action: () -> Unit,
) {
  val press = rememberUpdatedState(action)
  val live = rememberUpdatedState(enabled)
  DisposableEffect(key, command, control, option, shift, global, textFields) {
    val release = BloomShortcuts.register(
      BloomShortcutEntry(key, command, control, option, shift, global, textFields, { live.value }) { press.value() },
    )
    onDispose { release() }
  }
}

/**
 * `.keyboardShortcut(key, …, .scoped)`: a shortcut of the view that fires only while the focus is inside it (a find bar's field):
 * registered while the view is composed, as [BloomShortcut]'s, and enabled while the view holds the focus.
 */
fun Modifier.bloomScopedShortcut(
  key: String,
  command: Boolean = false,
  control: Boolean = false,
  option: Boolean = false,
  shift: Boolean = false,
  textFields: Boolean = false,
  enabled: Boolean = true,
  action: () -> Unit,
): Modifier = composed {
  var within by remember { mutableStateOf(false) }
  val press = rememberUpdatedState(action)
  val live = rememberUpdatedState(enabled)
  val focused = rememberUpdatedState(within)
  DisposableEffect(key, command, control, option, shift, textFields) {
    val release = BloomShortcuts.register(
      BloomShortcutEntry(key, command, control, option, shift, false, textFields, { live.value && focused.value }) { press.value() },
    )
    onDispose { release() }
  }
  onFocusChanged { within = it.hasFocus }
}
