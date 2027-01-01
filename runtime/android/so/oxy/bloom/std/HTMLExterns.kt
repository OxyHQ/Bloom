// `stdlib/Bloom/HTML.bloom`'s `HTMLContent` for the kotlin-compose backend: a sanitised document (written back by `serializeHTML`, every text
// and attribute escaped) in a platform `WebView` inside a Compose `AndroidView`, with no dependency beyond the platform. JavaScript, DOM
// storage, files and content URIs are off; the view loads nothing but its own document and the pictures `sanitizeHTML` routed (the hosts
// it was given): any other request is answered empty, never fetched. A press on a link never navigates the view: an http(s), mailto or tel
// address opens outside it (the browser, the mail app, the phone). The document is drawn in the theme's ink and accent on a transparent
// background, as tall as its content (the reader's scroll is the only one) and as wide as its column.
package so.oxy.bloom.std

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.viewinterop.AndroidView
import java.io.ByteArrayInputStream
import so.oxy.bloom.ui.BloomTheme
import so.oxy.bloom.ui.LocalContentBackdrop

/** The schemes a press may open outside the view. */
private val HTML_OPENABLE = setOf("http", "https", "mailto", "tel")

/** A colour as CSS (`#rrggbb`, its alpha as `rgba`). */
private fun cssColor(color: Color): String {
  val argb = color.toArgb()
  val alpha = (argb ushr 24) and 0xff
  val rgb = argb and 0xffffff
  return if (alpha == 0xff) String.format("#%06x", rgb) else "rgba(${(rgb shr 16) and 0xff},${(rgb shr 8) and 0xff},${rgb and 0xff},${alpha / 255.0})"
}

/** The document the view loads: the sanitised body under the frame the web draws it in (`html-content.ts`'s `BASE_CSS`). */
internal fun htmlDocument(body: String, ink: String, accent: String, quiet: String, rule: String): String =
  """<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">""" +
    """<style>html,body{margin:0;padding:0;background:transparent;color:$ink;overflow-wrap:break-word;""" +
    """font-family:sans-serif;font-size:15px;line-height:1.5}""" +
    """img{max-width:100%;height:auto}a{color:$accent}pre,code{white-space:pre-wrap;overflow-wrap:break-word}table{max-width:100%}""" +
    """blockquote{margin:0 0 0 8px;padding-left:12px;border-left:3px solid $rule;color:$quiet}</style></head><body>""" +
    body + "</body></html>"

/** Whether a request may load: the document itself, or a picture from a host the sanitiser routed to. */
internal fun htmlRequestAllowed(url: Uri, hosts: Set<String>): Boolean {
  val scheme = url.scheme?.lowercase() ?: return false
  if (scheme == "about" || (scheme == "data" && url.toString().startsWith("data:text/html"))) return true
  if (scheme != "https") return false
  return (url.host?.lowercase() ?: return false) in hosts
}

private fun openOutside(view: View, uri: Uri) {
  if (uri.scheme?.lowercase() !in HTML_OPENABLE) return
  try {
    view.context.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  } catch (_: ActivityNotFoundException) {}
}

@Composable @androidx.compose.ui.UiComposable
internal fun htmlContentSurface(
  @Suppress("UNUSED_PARAMETER") tree: String,
  html: String,
  hosts: List<String>,
  label: String,
) {
  LocalContentBackdrop.current?.SinglePassSurface()
  val context = LocalContext.current
  val palette = BloomTheme.palette
  val document = htmlDocument(
    html,
    cssColor(palette.foreground),
    cssColor(palette.primaryText),
    cssColor(palette.mutedForeground),
    cssColor(palette.border),
  )
  val allowed = remember(hosts) { hosts.map { it.lowercase() }.toSet() }
  val view = remember {
    WebView(context).apply {
      settings.javaScriptEnabled = false
      settings.domStorageEnabled = false
      settings.allowFileAccess = false
      settings.allowContentAccess = false
      settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
      settings.setSupportMultipleWindows(false)
      settings.javaScriptCanOpenWindowsAutomatically = false
      settings.cacheMode = WebSettings.LOAD_NO_CACHE
      setBackgroundColor(android.graphics.Color.TRANSPARENT)
      isVerticalScrollBarEnabled = false
      overScrollMode = View.OVER_SCROLL_NEVER
      layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    }
  }
  view.webViewClient = object : WebViewClient() {
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
      // The view never leaves its document: a pressed link opens outside it.
      if (request.hasGesture() && request.isForMainFrame) openOutside(view, request.url)
      return true
    }

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
      if (htmlRequestAllowed(request.url, allowed)) return null
      return WebResourceResponse("text/plain", "utf-8", 204, "No Content", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    }

    override fun onPageFinished(view: WebView, url: String?) {
      // As tall as what it drew, now that it has drawn it.
      view.requestLayout()
    }
  }
  AndroidView(
    factory = { view },
    modifier = Modifier.fillMaxWidth().semantics { if (label.isNotEmpty()) contentDescription = label },
    // Loaded again only when the document (or the theme it is drawn in) changes, not on every recomposition.
    update = {
      if (it.tag != document) {
        it.tag = document
        it.loadDataWithBaseURL(null, document, "text/html", "utf-8", null)
      }
    },
    onRelease = { it.destroy() },
  )
}
