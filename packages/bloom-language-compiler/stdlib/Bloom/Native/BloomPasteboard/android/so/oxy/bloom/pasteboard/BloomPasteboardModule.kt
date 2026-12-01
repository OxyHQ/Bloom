// Bloom's pasteboard (ADR 0004: Bloom's own platform API, no Expo module): the Android side of
// `extern native "BloomPasteboard"` (stdlib/Bloom/Pasteboard.bloom).
package so.oxy.bloom.pasteboard

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil

/**
 * `Pasteboard.general`: the system's `ClipboardManager`, as text. It is read and written on the
 * main thread, where Android requires it; reading needs the app in front (Android 10+), and a
 * read the system refuses is no text.
 *
 * [NativeBloomPasteboardSpec] is React Native's codegen output for the spec `bloom build`
 * generates from the Bloom interface, so the Kotlin compiler checks this class against it.
 */
/** Whether a clip is text (plain or HTML), what `string()` and `hasStrings()` read. */
private fun isText(description: ClipDescription): Boolean =
  description.hasMimeType(ClipDescription.MIMETYPE_TEXT_PLAIN) ||
    description.hasMimeType(ClipDescription.MIMETYPE_TEXT_HTML)

class BloomPasteboardModule(context: ReactApplicationContext) : NativeBloomPasteboardSpec(context) {
  private val clipboard: ClipboardManager
    get() = reactApplicationContext.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

  override fun setString(text: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        clipboard.setPrimaryClip(ClipData.newPlainText("text", text))
        promise.resolve(true)
      } catch (error: Exception) {
        promise.reject("BloomPasteboard", "the system refused the copy", error)
      }
    }
  }

  override fun string(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        // Text only, as UIPasteboard.string: an image's or a file's clip (whose coerced text is its
        // content: URI) is no text.
        val clip = clipboard.primaryClip
        val holdsText = clipboard.primaryClipDescription?.let(::isText) == true
        val text =
          if (holdsText && clip != null && clip.itemCount > 0) clip.getItemAt(0).coerceToText(reactApplicationContext)
          else null
        promise.resolve(text?.toString())
      } catch (_: SecurityException) {
        promise.resolve(null)
      }
    }
  }

  override fun hasStrings(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      promise.resolve(clipboard.primaryClipDescription?.let(::isText) == true)
    }
  }
}
