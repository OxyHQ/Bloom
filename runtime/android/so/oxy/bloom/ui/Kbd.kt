// `Kbd("Mod+K")` on Android, as the DOM's `kbd.ts` draws it (the kit's `Kbd`): a hint for a keyboard shortcut, each chord on a fully
// rounded pill in the popover fill, the label in the muted ink (12/16 semibold, 2 above and below, 4 beside; `.size(.sm)` 11/15 and 1),
// `then` between the steps of a sequence. The text is a chord as `.keyboardShortcut` reads it (`Mod+K`, `Shift+?`, `g h`), written as a
// platform that is not Apple's writes it (`Ctrl+K`); a text that is no chord is drawn as it is.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** One chord of a shortcut (the DOM's `Chord`): its key (a lower-case character or a W3C key name) and its modifiers. */
data class KeyChord(
  val key: String,
  val mod: Boolean = false,
  val ctrl: Boolean = false,
  val alt: Boolean = false,
  val shift: Boolean = false,
  val meta: Boolean = false,
)

private val NAMED_KEYS: Map<String, String> =
  (
    listOf(
      "Enter", "Escape", "Tab", "Backspace", "Delete", "Insert", "Home", "End", "PageUp", "PageDown",
      "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
    ) + (1..24).map { "F$it" }
  ).associateBy { it.lowercase() }

private val KEY_ALIASES = mapOf(
  "esc" to "Escape",
  "return" to "Enter",
  "up" to "ArrowUp",
  "down" to "ArrowDown",
  "left" to "ArrowLeft",
  "right" to "ArrowRight",
)

// i18n-exempt: key names, printed on the keys themselves.
private val KEY_NAMES = mapOf(
  "Escape" to "Esc",
  "Delete" to "Del",
  "Insert" to "Ins",
  "PageUp" to "PgUp",
  "PageDown" to "PgDn",
  "ArrowUp" to "↑",
  "ArrowDown" to "↓",
  "ArrowLeft" to "←",
  "ArrowRight" to "→",
  " " to "Space",
  "+" to "+",
)

private fun parseKey(text: String): String? {
  if (text.length == 1) return text.lowercase()
  val lower = text.lowercase()
  if (lower == "space") return " "
  if (lower == "plus") return "+"
  return NAMED_KEYS[lower] ?: KEY_ALIASES[lower]
}

private val CHORD = Regex("""^((?:\s*[A-Za-z]+\s*\+)*)\s*(.+?)\s*$""")

/** A chord from its declared text (`Mod+K`), or null when the text is not one. */
fun parseKeyChord(text: String): KeyChord? {
  val match = CHORD.find(text) ?: return null
  var mod = false
  var ctrl = false
  var alt = false
  var shift = false
  var meta = false
  for (part in match.groupValues[1].split('+')) {
    when (part.trim().lowercase()) {
      "" -> {}
      "mod" -> mod = true
      "ctrl" -> ctrl = true
      "alt" -> alt = true
      "shift" -> shift = true
      "meta" -> meta = true
      else -> return null
    }
  }
  val key = parseKey(match.groupValues[2]) ?: return null
  return KeyChord(key, mod, ctrl, alt, shift, meta)
}

/** A sequence (`g h`, `Mod+K Mod+S`): each step a chord, or null when one is not. */
fun parseKeySequence(text: String): List<KeyChord>? {
  val steps = if (text.trim().isEmpty()) listOf(text) else text.trim().split(Regex("\\s+"))
  return steps.map { parseKeyChord(it) ?: return null }
}

/** The chord as a hint draws it off Apple's platforms: the names joined with `+` (`Mod+Shift+Z` is `Ctrl+Shift+Z`). */
fun formatKeyChord(chord: KeyChord): String {
  val parts = mutableListOf<String>()
  if (chord.ctrl || chord.mod) parts += "Ctrl"
  if (chord.alt) parts += "Alt"
  if (chord.shift) parts += "Shift"
  if (chord.meta) parts += "Meta"
  val key = chord.key
  parts += KEY_NAMES[key] ?: when {
    key == " " -> "Space"
    key == "+" -> "Plus"
    key.length == 1 -> key.uppercase()
    else -> key
  }
  return parts.joinToString("+")
}

/** The pills' labels of a hint: one for each chord of the text, or the text itself when it is no chord. */
fun kbdLabels(text: String): List<String> = parseKeySequence(text)?.map(::formatKeyChord) ?: listOf(text)

/** `Kbd(text)`: a shortcut's hint, a pill for each chord. */
@Composable @androidx.compose.ui.UiComposable
fun Kbd(text: String, size: ControlSize = ControlSize.md, modifier: Modifier = Modifier) {
  val small = size == ControlSize.sm || size == ControlSize.xs
  Row(modifier, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
    kbdLabels(text).forEachIndexed { at, label ->
      if (at > 0) Text("then", font = fontOfSize(12.0), leading = leadingOf(16.0), foreground = Colors.muted)
      KeyPill(label, small)
    }
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun KeyPill(label: String, small: Boolean) {
  Box(
    Modifier
      .background(Colors.popover, RoundedCornerShape(percent = 50))
      .padding(horizontal = 4.dp, vertical = if (small) 1.dp else 2.dp),
    contentAlignment = Alignment.Center,
  ) {
    Text(
      label,
      font = fontOfSize(if (small) 11.0 else 12.0),
      leading = leadingOf(if (small) 15.0 else 16.0),
      weight = FontWeight.SemiBold,
      foreground = Colors.muted,
      lines = 1,
    )
  }
}
