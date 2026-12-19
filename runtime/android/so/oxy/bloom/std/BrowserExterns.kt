// `stdlib/Bloom/Browser.bloom`'s externs for the kotlin-compose backend: a web page opens in a Custom Tab
// (any other URL in the system app that takes it, `UrlOpener.kt`) (the `ACTION_VIEW` intent with the Custom Tabs session extra, which a browser that has them honours
// and any other treats as a plain view, with no androidx.browser dependency); there is no page, so
// `Browser.origin` is `none`; a sign-in (`Browser.openAuthSession`) is a Custom Tab whose return the
// app answers (`BloomAuthSession`); and there are no popups: `PopupWindow.open` is `none`, so the popup
// externs below are never reached.
package so.oxy.bloom.std

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle

/**
 * `Browser.canOpen(url)`: whether an activity takes it: a view of it (a browser's, for `http` and `https`), the dialer's `DIAL` for
 * `tel:`, a `SENDTO` for `sms:`, `smsto:`, `mms:`, `mmsto:` and `mailto:` (the intents `queries: [.scheme(…)]` names in the manifest,
 * `scheme_intents` in `package.rs`: Android 11+ resolves no other). A tablet with no phone app has none for `tel:`, so false.
 */
internal fun browserCanOpen(url: String): Boolean {
  val uri = Uri.parse(url)
  val scheme = uri.scheme?.lowercase() ?: return false
  val target = urlOpener(scheme) ?: return false
  val asks = buildList {
    add(Intent(Intent.ACTION_VIEW, uri).apply { if (target == UrlOpener.browser) addCategory(Intent.CATEGORY_BROWSABLE) })
    systemIntent(target, uri)?.takeIf { it.action != Intent.ACTION_VIEW }?.let(::add)
  }
  val manager = BloomPlatform.context.packageManager
  return asks.any { ask ->
    val found =
      if (Build.VERSION.SDK_INT >= 33) {
        manager.resolveActivity(ask, PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong()))
      } else {
        @Suppress("DEPRECATION")
        manager.resolveActivity(ask, PackageManager.MATCH_DEFAULT_ONLY)
      }
    found != null
  }
}

/** The system app's intent for a URL that is no web page (`UrlOpener.kt`): the dialer, a `SENDTO`, or a view; none for a page. */
private fun systemIntent(target: UrlOpener, uri: Uri): Intent? = when (target) {
  UrlOpener.browser -> null
  UrlOpener.dial -> Intent(Intent.ACTION_DIAL, uri)
  UrlOpener.sendTo -> Intent(Intent.ACTION_SENDTO, uri)
  UrlOpener.view -> Intent(Intent.ACTION_VIEW, uri)
}

/**
 * `Browser.open(url)`: a web page in the in-app browser (`Links.kt`'s Custom Tab, warmed up as the app starts, else the default
 * browser); any other URL to the system app that takes it, as React Native's `Linking.openURL` (`tel:` the dialer, `sms:` and
 * `mailto:` the app that writes it, any other scheme the app that views it). False when there is no scheme or no app takes it.
 */
internal fun browserOpen(url: String): Boolean {
  val uri = Uri.parse(url)
  val target = urlOpener(uri.scheme) ?: return false
  val intent = systemIntent(target, uri) ?: return so.oxy.bloom.ui.BloomLinks.openInBrowser(BloomPlatform.context, uri)
  val context = BloomPlatform.context
  if (context !is android.app.Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  return try {
    context.startActivity(intent)
    true
  } catch (_: ActivityNotFoundException) {
    false
  } catch (_: RuntimeException) {
    false
  }
}

/** `Browser.openAuthSession(_:returningTo:)`: the provider in a Custom Tab, its return answered here (`BloomAuthSession`), never routed. */
internal suspend fun authSessionOpen(url: String, returnTo: String, signal: TaskSignal?): String? =
  so.oxy.bloom.ui.BloomAuthSession.open(url, returnTo, signal)

/**
 * `share(url:title:text:)`: an `ACTION_SEND` of plain text in the system's chooser, [text] before the link on its own line (Android's
 * sheet takes only text), [title] as the subject, started from the activity in front when there is one. Where nothing can take it, the
 * text and the link go to the clipboard (`copied`). The chooser does not say whether the person then picked an app: `shared`.
 */
internal suspend fun shareOut(url: String, title: String, text: String): String {
  val body = if (text.isEmpty()) url else "$text\n\n$url"
  val send = Intent(Intent.ACTION_SEND).apply {
    type = "text/plain"
    putExtra(Intent.EXTRA_TEXT, body)
    if (title.isNotEmpty()) putExtra(Intent.EXTRA_SUBJECT, title)
  }
  val chooser = Intent.createChooser(send, title.ifEmpty { null }).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  val shared = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main.immediate) {
    runCatching { BloomPlatform.context.startActivity(chooser) }.isSuccess
  }
  if (shared) return "shared"
  return runCatching {
    val clipboard = BloomPlatform.context.getSystemService(android.content.ClipboardManager::class.java) ?: error("no clipboard")
    clipboard.setPrimaryClip(android.content.ClipData.newPlainText(null, body))
  }.fold(onSuccess = { "copied" }, onFailure = { "failed" })
}

/** There is no page on Android: `Browser.origin` is `none`. */
internal fun pageOrigin(): String? = null

/** There is no page address on Android: `Browser.fragment` is `none`. */
internal fun pageFragment(): String? = null

/** There is no page address on Android: `Browser.clearFragment()` does nothing. */
internal fun pageClearFragment() {}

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

/** Android has no tab of the app's to leave: `Browser.open(_:target: .sameTab)` opens a Custom Tab, as `.newTab` does. */
@Suppress("UNUSED_PARAMETER")
internal fun browserNavigate(url: String): Boolean = false

/** An app is never inside another page's frame on Android: `EmbeddingPage.isEmbedded` is false. */
internal fun pageIsFramed(): Boolean = false

/** `Browser.scrollPageToTop()`: there is no page on Android (a list goes back to its top itself). */
internal fun pageScrollToTop(): Boolean = false

/** `Browser.rememberSignedIn(_:)`: Android has no page whose first paint reads it. */
@Suppress("UNUSED_PARAMETER")
internal fun pageSignedIn(signedIn: Boolean) {}

/** `Browser.remembersSignedIn`: Android keeps nothing for a page's first paint. */
internal fun pageRemembersSignedIn(): Boolean = false

/** `Browser.servedLanguage`: no server served a page on Android. */
internal fun pageServedLanguage(): String? = null

/** `Browser.interfaceLanguage`: no server asked for one on Android. */
internal fun pageInterfaceLanguage(): String? = null

/** `Browser.removeServedFrame()`: there is no server frame on Android. */
internal fun pageRemoveServedFrame() {}

@Suppress("UNUSED_PARAMETER")
internal fun embedderPost(json: String, origin: String): Boolean = false

@Suppress("UNUSED_PARAMETER")
internal suspend fun embedderNext(origins: List<String>, signal: TaskSignal?): String = ""

/** An app is never a page another page opened as a popup on Android: `OpenerPage.hasOpener` is false. */
internal fun pageHasOpener(): Boolean = false

/** `OpenerPage.answer(_:to:)`: there is no opener on Android. */
@Suppress("UNUSED_PARAMETER")
internal fun openerAnswer(json: String, origin: String): Boolean = false

/** `OpenerPage.close()`: there is no page window on Android. */
internal fun pageCloseWindow() {}
