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
import androidx.compose.runtime.SideEffect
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

  /** The activity the app's root draws in ([BloomLinkHost]): a Custom Tab opened from it is in the app's task, under its next deep link. */
  @Volatile private var host: java.lang.ref.WeakReference<Context>? = null

  /** The in-app browser's toolbar colour (ARGB) the root last drew with. */
  @Volatile internal var hostToolbar: Int? = null

  internal fun attach(context: Context) {
    host = java.lang.ref.WeakReference(context)
  }

  internal fun detach(context: Context) {
    if (host?.get() === context) host = null
  }

  /** What a link is opened from when no view gives it a context (an extern): the root's activity, else the application. */
  internal val hostContext: Context get() = host?.get() ?: so.oxy.bloom.std.BloomPlatform.context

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
    BloomLinks.attach(context)
    onDispose { BloomLinks.detach(context) }
  }
  SideEffect { BloomLinks.hostToolbar = toolbar }
  CompositionLocalProvider(LocalUriHandler provides handler, content = content)
}

/**
 * `Browser.openAuthSession(_:returningTo:)` on Android: the provider's page in a Custom Tab opened from the app's activity, and the
 * address the provider sends the person back to (the app's scheme or one of its App Links) handed to the screen that asked. The
 * return arrives as a deep link (`MainActivity`'s new intent, then [Navigation.open]), which [take] answers instead of opening it
 * as a route: no screen is pushed and the app stays where it was. The activity coming back to the front with no return (the person
 * closed the tab or pressed Back) ends the session with none; so does a newer session. One session at a time.
 */
object BloomAuthSession {
  private class Waiting(val back: Uri, val answer: kotlinx.coroutines.CompletableDeferred<String?>) {
    /** The app's activity went behind the tab since it opened. */
    var left = false
  }

  /** The session waiting for its return; read and written on the main thread. */
  private var waiting: Waiting? = null
  private var watching = false
  private val main by lazy { android.os.Handler(android.os.Looper.getMainLooper()) }

  /** How long the activity back in front waits for a return before the session is none: a browser may hand it over just after. */
  private const val RETURN_GRACE_MS = 400L

  /** Opens [url] and answers the address the provider sends the person back to when it is [returnTo]'s; null when they leave first. */
  suspend fun open(url: String, returnTo: String, signal: so.oxy.bloom.std.TaskSignal?): String? {
    val page = Uri.parse(url)
    val back = Uri.parse(returnTo)
    if (page.scheme?.lowercase() !in setOf("http", "https") || back.scheme.isNullOrEmpty()) return null
    val mine = Waiting(back, kotlinx.coroutines.CompletableDeferred())
    signal?.onAbort { mine.answer.cancel() }
    kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main.immediate) {
      waiting?.answer?.complete(null)
      waiting = mine
      watch()
      if (!BloomLinks.openInBrowser(BloomLinks.hostContext, page, BloomLinks.hostToolbar)) finish(mine, null)
    }
    try {
      return mine.answer.await()
    } finally {
      main.post { if (waiting === mine) waiting = null }
    }
  }

  /** Takes [uri] when it is the address the session waits for: the session answers it, and true says no route opens it. */
  fun take(uri: Uri): Boolean {
    val now = waiting ?: return false
    if (!returns(uri, now.back)) return false
    finish(now, uri.toString())
    return true
  }

  /**
   * Whether [uri] is [back]'s place: the same scheme and, for the web, the same host and path; for an app's scheme the same
   * segments, its authority the first (`gemies:/connectors` and `gemies://connectors` are one). The query and fragment are not compared.
   */
  fun returns(uri: Uri, back: Uri): Boolean {
    val scheme = uri.scheme?.lowercase() ?: return false
    if (scheme != back.scheme?.lowercase()) return false
    if (scheme == "http" || scheme == "https") {
      return uri.host.equals(back.host, ignoreCase = true) && uri.pathSegments.orEmpty() == back.pathSegments.orEmpty()
    }
    return Navigation.segments(uri) == Navigation.segments(back)
  }

  private fun finish(session: Waiting, value: String?) {
    if (waiting === session) waiting = null
    session.answer.complete(value)
  }

  /** Follows the app's activities: one going behind the tab, then coming back with no return, ends the session. */
  private fun watch() {
    if (watching) return
    val application = so.oxy.bloom.std.BloomPlatform.context as? android.app.Application ?: return
    watching = true
    application.registerActivityLifecycleCallbacks(object : android.app.Application.ActivityLifecycleCallbacks {
      override fun onActivityPaused(activity: Activity) {
        waiting?.left = true
      }

      override fun onActivityResumed(activity: Activity) {
        val now = waiting ?: return
        if (!now.left) return
        main.postDelayed({ if (waiting === now) finish(now, null) }, RETURN_GRACE_MS)
      }

      override fun onActivityCreated(activity: Activity, savedInstanceState: android.os.Bundle?) {}

      override fun onActivityStarted(activity: Activity) {}

      override fun onActivityStopped(activity: Activity) {}

      override fun onActivitySaveInstanceState(activity: Activity, outState: android.os.Bundle) {}

      override fun onActivityDestroyed(activity: Activity) {}
    })
  }
}
