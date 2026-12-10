// `stdlib/Bloom/Pasteboard.bloom`'s externs for the kotlin-compose backend: `Pasteboard.general` on
// the system's `ClipboardManager`, as text, as Bloom's own pasteboard module (`BloomPasteboard`'s
// `BloomPasteboardModule.kt`) reads and writes it for a React Native build. It is read and written
// on the main thread, where Android requires it; reading needs the app in front (Android 10+), and
// a read the system refuses is no text.
package so.oxy.bloom.std

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private val clipboard: ClipboardManager
  get() = BloomPlatform.context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

/** Whether a clip is text (plain or HTML), what `string()` and `hasStrings()` read. */
private fun isText(description: ClipDescription): Boolean =
  description.hasMimeType(ClipDescription.MIMETYPE_TEXT_PLAIN) ||
    description.hasMimeType(ClipDescription.MIMETYPE_TEXT_HTML)

internal suspend fun pasteboardSet(text: String) {
  withContext(Dispatchers.Main.immediate) { clipboard.setPrimaryClip(ClipData.newPlainText("text", text)) }
}

internal suspend fun pasteboardGet(): String? =
  withContext(Dispatchers.Main.immediate) {
    try {
      // Text only, as UIPasteboard.string: an image's or a file's clip (whose coerced text is its
      // content: URI) is no text.
      val clip = clipboard.primaryClip
      val holdsText = clipboard.primaryClipDescription?.let(::isText) == true
      if (holdsText && clip != null && clip.itemCount > 0) clip.getItemAt(0).coerceToText(BloomPlatform.context)?.toString() else null
    } catch (_: SecurityException) {
      null
    }
  }

internal suspend fun pasteboardHasString(): Boolean =
  withContext(Dispatchers.Main.immediate) {
    try {
      clipboard.primaryClipDescription?.let(::isText) == true
    } catch (_: SecurityException) {
      false
    }
  }

/** A React Native port's own clipboard: a native build has the system's, so it is not used. */
internal fun pasteboardInstall(clipboard: JSONValue) {}
