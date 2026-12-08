// `stdlib/Bloom/Browser.bloom`'s externs for the kotlin-compose backend: a URL opens in a Custom Tab
// (the `ACTION_VIEW` intent with the Custom Tabs session extra, which a browser that has them honours
// and any other treats as a plain view, with no androidx.browser dependency); there is no page, so
// `Browser.origin` is `none`; and there are no popups: `PopupWindow.open` is `none`, so the popup
// externs below are never reached.
package so.oxy.bloom.std

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle

internal fun browserOpen(url: String): Boolean {
  val uri = Uri.parse(url)
  if (uri.scheme == null) return false
  val intent =
    Intent(Intent.ACTION_VIEW, uri).apply {
      // `CustomTabsIntent.EXTRA_SESSION`: present (null) asks for a Custom Tab.
      putExtras(Bundle().apply { putBinder("android.support.customtabs.extra.SESSION", null) })
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
  return try {
    BloomPlatform.context.startActivity(intent)
    true
  } catch (_: ActivityNotFoundException) {
    false
  }
}

/** There is no page on Android: `Browser.origin` is `none`. */
internal fun pageOrigin(): String? = null

@Suppress("UNUSED_PARAMETER")
internal fun popupOpen(name: String, width: Long, height: Long): Long = -1L

@Suppress("UNUSED_PARAMETER")
internal fun popupNavigate(id: Long, url: String): Boolean = false

@Suppress("UNUSED_PARAMETER")
internal fun popupClose(id: Long) {}

@Suppress("UNUSED_PARAMETER")
internal fun popupIsClosed(id: Long): Boolean = true

@Suppress("UNUSED_PARAMETER")
internal suspend fun popupNext(id: Long, signal: TaskSignal?): String = "{\"kind\":\"closed\"}"
