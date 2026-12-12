// Links on Android: every link the app opens (`@Environment(\.openURL)`, a `Link`, a link run of a text, `push(href:)` to another
// site, Markdown's) goes through one opener ([BloomLinks.open]), which the activity's root provides as Compose's `LocalUriHandler`
// ([BloomLinkHost]):
//
// - a web address the app itself answers (its App Links' hosts, `bloom.json`'s `links`: the manifest's own intent filters say so) opens
//   in the app, at its route, as a deep link does;
// - any other `http(s)` address opens in the in-app browser, an Android Custom Tab: its toolbar in the theme's colour, with its share
//   and "open in browser" menu, and Back returns to the app as it was; the browser's engine is warmed up as the app starts. With no
//   Custom Tabs browser on the device, the default browser opens it;
// - `mailto:`, `tel:`, `geo:`, an app's own scheme and the rest go to the system, to whatever app takes them;
// - a scheme that runs or reads something instead of naming a place (`javascript:`, `data:`, `file:`, `content:`, `intent:`, …) opens
//   nothing: links come from what people write (a post, a bio, a federated account), so these are refused, as Mention's original
//   `openExternalLink` refused every scheme but the web's and the OS handlers';
// - a path of the app's own (`/p/42`) is a route of the app.
package so.oxy.bloom.ui

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.browser.customtabs.CustomTabsServiceConnection
import androidx.browser.customtabs.CustomTabsSession
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler

/** Where a link goes ([BloomLinks.destination]). */
enum class LinkDestination { app, browser, system, route, none }

/** The schemes no link opens ([BloomLinks.destination]): they run code, read the device's files or launch a component, never name a place. */
val REFUSED_LINK_SCHEMES = setOf("javascript", "vbscript", "data", "file", "content", "intent", "android-app", "blob", "filesystem", "about")

object BloomLinks {
  private var session: CustomTabsSession? = null
  private var connection: CustomTabsServiceConnection? = null

  /**
   * Where [href] goes from the app [packageName], given whether the app answers a web address itself ([answers]: its App Links). Pure,
   * so a test reads it without a device.
   */
  fun destination(href: String, answers: (Uri) -> Boolean = { false }): LinkDestination {
    if (href.isBlank()) return LinkDestination.none
    if (href.startsWith("/") && !href.startsWith("//")) return LinkDestination.route
    val uri = runCatching { Uri.parse(if (href.startsWith("//")) "https:$href" else href) }.getOrNull() ?: return LinkDestination.none
    return when (uri.scheme?.lowercase()) {
      null -> LinkDestination.route
      "http", "https" -> if (answers(uri)) LinkDestination.app else LinkDestination.browser
      in REFUSED_LINK_SCHEMES -> LinkDestination.none
      else -> LinkDestination.system
    }
  }

  /** Whether this app's manifest answers [uri] itself (an App Link or an intent filter for its host). */
  private fun appAnswers(context: Context, uri: Uri): Boolean {
    val intent = Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(context.packageName)
    return runCatching {
      context.packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY).isNotEmpty()
    }.getOrDefault(false)
  }

  /** Opens [href] where it goes; [toolbar] is the in-app browser's toolbar colour (ARGB). False when nothing could open it. */
  fun open(context: Context, href: String, toolbar: Int? = null): Boolean =
    when (destination(href) { appAnswers(context, it) }) {
      LinkDestination.route -> {
        navigationAddress(href)
        true
      }
      LinkDestination.app -> {
        Navigation.open(Uri.parse(if (href.startsWith("//")) "https:$href" else href))
        true
      }
      LinkDestination.browser -> openInBrowser(context, Uri.parse(if (href.startsWith("//")) "https:$href" else href), toolbar)
      LinkDestination.system -> view(context, Uri.parse(href))
      LinkDestination.none -> false
    }

  /** The in-app browser (a Custom Tab), else the default browser. */
  fun openInBrowser(context: Context, uri: Uri, toolbar: Int? = null): Boolean {
    val builder = CustomTabsIntent.Builder(session)
      .setShowTitle(true)
      .setShareState(CustomTabsIntent.SHARE_STATE_ON)
      .setUrlBarHidingEnabled(true)
    if (toolbar != null) {
      builder.setDefaultColorSchemeParams(CustomTabColorSchemeParams.Builder().setToolbarColor(toolbar).build())
    }
    val tab = builder.build()
    if (context !is Activity) tab.intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return try {
      tab.launchUrl(context, uri)
      true
    } catch (_: ActivityNotFoundException) {
      view(context, uri)
    } catch (_: RuntimeException) {
      view(context, uri)
    }
  }

  private fun view(context: Context, uri: Uri): Boolean {
    val intent = Intent(Intent.ACTION_VIEW, uri)
    if (context !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return try {
      context.startActivity(intent)
      true
    } catch (_: ActivityNotFoundException) {
      false
    } catch (_: RuntimeException) {
      false
    }
  }

  /** Binds the Custom Tabs browser and warms its engine up, once: the first link opens without the browser's cold start. */
  fun warmUp(context: Context) {
    if (connection != null) return
    val provider = CustomTabsClient.getPackageName(context, null) ?: return
    val bound = object : CustomTabsServiceConnection() {
      override fun onCustomTabsServiceConnected(name: ComponentName, client: CustomTabsClient) {
        runCatching { client.warmup(0L) }
        session = runCatching { client.newSession(null) }.getOrNull()
      }

      override fun onServiceDisconnected(name: ComponentName) {
        session = null
        connection = null
      }
    }
    connection = bound
    runCatching { CustomTabsClient.bindCustomTabsService(context.applicationContext, provider, bound) }
      .onFailure { connection = null }
  }

  /** Tells the browser [href] is likely next (a press going down on a link), so it can start loading it. */
  fun mayOpen(href: String) {
    if (destination(href) != LinkDestination.browser) return
    runCatching { session?.mayLaunchUrl(Uri.parse(href), null, null) }
  }
}

/**
 * The app's link opener for everything under it ([LocalUriHandler]): [BloomLinks.open] from the activity, the in-app browser's toolbar
 * in the theme's page colour. The generated activity places it at the root.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomLinkHost(content: @Composable () -> Unit) {
  val context = LocalContext.current
  val toolbar by rememberUpdatedState(Colors.page.toArgb())
  val handler = remember(context) {
    object : UriHandler {
      override fun openUri(uri: String) {
        if (!BloomLinks.open(context, uri, toolbar)) throw IllegalArgumentException("nothing opens $uri")
      }
    }
  }
  DisposableEffect(context) {
    BloomLinks.warmUp(context)
    onDispose {}
  }
  CompositionLocalProvider(LocalUriHandler provides handler, content = content)
}
