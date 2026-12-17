// `stdlib/Bloom/RichText.bloom`'s externs for the kotlin-compose backend: the field writes plain text in Bloom's `TextEditor`. The
// binding's HTML is shown as its text (`toText`, the module's `htmlPlainText`) and what is typed is written back as HTML (`fromText`,
// `richTextFromPlain`); the value the field wrote itself is never read back into it (its text, a trailing line break included, is
// already on screen), so the caret stays where it is. Formatting commands do nothing here: `richTextFormats` says so, and a toolbar is
// drawn only where it acts.
package so.oxy.bloom.std

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue

/** One field's state: the HTML it wrote last, and its focus as a request from `RichTextController.focus()`. */
internal class RichTextRig {
  var emitted: String? = null
  val focused = mutableStateOf(false)
}

internal fun richTextSession(): Any = RichTextRig()

internal fun richTextFormats(): Boolean = false

internal fun richTextRun(
  @Suppress("UNUSED_PARAMETER") session: Any?,
  @Suppress("UNUSED_PARAMETER") command: String,
  @Suppress("UNUSED_PARAMETER") argument: String,
) {}

internal fun richTextFocus(session: Any?) {
  (session as? RichTextRig)?.focused?.value = true
}

@Composable @androidx.compose.ui.UiComposable
internal fun richTextSurface(
  session: Any?,
  read: () -> String,
  write: (String) -> Unit,
  @Suppress("UNUSED_PARAMETER") tree: (String) -> String,
  toText: (String) -> String,
  fromText: (String) -> String,
  placeholder: String,
  label: String,
  lines: Long,
  autoFocus: Boolean,
  @Suppress("UNUSED_PARAMETER") onFormats: (List<String>) -> Unit,
  @Suppress("UNUSED_PARAMETER") onComposing: (Boolean) -> Unit,
) {
  val rig = session as RichTextRig
  val html = read()
  var text by remember { mutableStateOf(toText(html)) }
  // The app's value, shown when it is not the field's own.
  LaunchedEffect(html) {
    if (html != rig.emitted) {
      text = toText(html)
      rig.emitted = html
    }
  }
  so.oxy.bloom.ui.TextEditor(
    Binding(
      { text },
      { next ->
        text = next
        val written = fromText(next)
        rig.emitted = written
        write(written)
      },
    ),
    label = label,
    placeholder = placeholder.ifEmpty { null },
    rows = lines,
    autoResize = Long.MAX_VALUE,
    autoFocus = autoFocus,
    focused = Binding({ rig.focused.value }, { rig.focused.value = it }),
  )
}
