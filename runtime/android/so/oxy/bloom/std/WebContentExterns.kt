// `stdlib/Bloom/WebContent.bloom`'s externs for the kotlin-compose backend: a third party's page in a platform `WebView`
// inside a Compose `AndroidView`, with no dependency beyond the platform. JavaScript runs (a provider's page needs it); no
// JavaScript interface is ever added, files and content URIs are not reachable, mixed content is refused, and a page that
// sends the `WebView` to an origin it was not given opens that address in the browser instead. Messages are the
// platform's web message channel (API 23): the app posts with `postWebMessage` at the page's origin only, and the page
// posts back through the `MessagePort` handed to it with `{"bloom":"connect"}` after each load, which exists only when the
// program reads messages (`listens`). The platform's channel carries strings: each message is JSON text both ways.
package so.oxy.bloom.std

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView

/** What the runtime keeps of one channel: the `WebView` it reaches, the page's origin, and what waits for the page to load. */
internal class WebContentLine {
  @Volatile var view: WebView? = null
  @Volatile var origin: String? = null
  @Volatile var loaded: Boolean = false
  val pending: MutableList<String> = java.util.Collections.synchronizedList(mutableListOf())
  var port: WebMessagePort? = null
}

internal fun webContentChannel(): Any = WebContentLine()

/** `https:` anywhere, `http:` for this machine only (development): the page's origin, or null for any other URL. */
internal fun webContentOrigin(url: String): String? {
  val uri = runCatching { Uri.parse(url) }.getOrNull() ?: return null
  val scheme = uri.scheme?.lowercase() ?: return null
  val host = uri.host?.lowercase() ?: return null
  val local = host == "localhost" || host == "127.0.0.1" || host == "[::1]" || host == "::1"
  if (scheme != "https" && !(scheme == "http" && local)) return null
  val port = if (uri.port == -1 || (scheme == "https" && uri.port == 443) || (scheme == "http" && uri.port == 80)) "" else ":${uri.port}"
  return "$scheme://$host$port"
}

/** A web address the page may not take the view to: the system's browser shows it. Any other scheme is dropped. */
private fun openOutside(view: WebView, uri: Uri) {
  val scheme = uri.scheme?.lowercase()
  if (scheme != "https" && scheme != "http") return
  val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  try {
    view.context.startActivity(intent)
  } catch (_: ActivityNotFoundException) {}
}

private fun sendNow(line: WebContentLine, json: String): Boolean {
  val view = line.view ?: return false
  val origin = line.origin ?: return false
  view.post { runCatching { view.postWebMessage(WebMessage(json), Uri.parse(origin)) } }
  return true
}

internal fun webContentPost(channel: Any?, json: String): Boolean {
  val line = channel as? WebContentLine ?: return false
  if (line.view == null || line.origin == null) return false
  if (!line.loaded) {
    line.pending.add(json)
    return true
  }
  return sendNow(line, json)
}

/**
 * [permissions] are the web's `allow`: a `WebView` grants none of those features (its permission requests are refused), except
 * `autoplay`, which lets the page play its media without a gesture inside it. [referrer], when not empty, is the first load's
 * `Referer` (a provider that names who embeds it).
 */
@SuppressLint("SetJavaScriptEnabled")
@Suppress("UNUSED_PARAMETER")
@Composable @androidx.compose.ui.UiComposable
internal fun webContentSurface(
  channel: Any?,
  url: String,
  origins: List<String>,
  permissions: List<String>,
  title: String,
  listens: Boolean,
  // The web's `appPage` (a page of the app's own origin keeps it); Android has no app origin, so a page is always its own.
  @Suppress("UNUSED_PARAMETER") appPage: Boolean,
  referrer: String,
  onMessage: (String, String) -> Unit,
  onLoad: () -> Unit,
) {
  val line = channel as WebContentLine
  val origin = webContentOrigin(url) ?: return
  val context = LocalContext.current
  val hear = rememberUpdatedState(onMessage)
  val loaded = rememberUpdatedState(onLoad)
  val allowed = remember(origins, origin) {
    if (origins.isEmpty()) setOf(origin) else origins.map { webContentOrigin(it) ?: it }.toSet()
  }
  val view = remember(url) {
    WebView(context).apply {
      settings.javaScriptEnabled = true
      settings.domStorageEnabled = true
      settings.allowFileAccess = false
      settings.allowContentAccess = false
      settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
      settings.setSupportMultipleWindows(false)
      settings.javaScriptCanOpenWindowsAutomatically = false
      if ("autoplay" in permissions) settings.mediaPlaybackRequiresUserGesture = false
      if (title.isNotEmpty()) contentDescription = title
      webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
          if (!request.isForMainFrame) return false
          val target = request.url.toString()
          val to = webContentOrigin(target)
          // The page's own origin, or one it was given, stays in the view; any other address is the browser's.
          if (to != null && (to == origin || to in allowed)) return false
          openOutside(view, request.url)
          return true
        }

        override fun onPageFinished(view: WebView, address: String?) {
          line.loaded = true
          line.port?.close()
          line.port = null
          if (listens) {
            val ports = view.createWebMessageChannel()
            ports[0].setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
              override fun onMessage(port: WebMessagePort, message: WebMessage) {
                val from = webContentOrigin(view.url ?: "") ?: return
                if (from !in allowed) return
                // The text as a JSON string: WebContent.bloom reads a string holding a JSON object or array as that JSON.
                hear.value(from, org.json.JSONObject.quote(message.data ?: return))
              }
            })
            line.port = ports[0]
            runCatching { view.postWebMessage(WebMessage("{\"bloom\":\"connect\"}", arrayOf(ports[1])), Uri.parse(origin)) }
          }
          val queued = synchronized(line.pending) { line.pending.toList().also { line.pending.clear() } }
          for (json in queued) runCatching { view.postWebMessage(WebMessage(json), Uri.parse(origin)) }
          loaded.value()
        }
      }
      line.view = this
      line.origin = origin
      line.loaded = false
      if (referrer.isNotEmpty()) loadUrl(url, mapOf("Referer" to referrer)) else loadUrl(url)
    }
  }
  // Another URL is another view: the one before it is released (and destroyed) with its key.
  key(url) {
    AndroidView(
      factory = { view },
      modifier = Modifier.fillMaxSize(),
      onRelease = {
        line.port?.close()
        line.port = null
        if (line.view === it) {
          line.view = null
          line.origin = null
          line.loaded = false
          line.pending.clear()
        }
        it.destroy()
      },
    )
  }
}
