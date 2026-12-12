package so.oxy.bloom.ui

import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalUriHandler

/**
 * The app's navigator: its back stack as app paths (`/`, `/post/42`, `/search?q=x`), as
 * expo-router's router keeps it. `Environment.pathname` reads the route in front and
 * `Redirect(to:)` replaces it. The host provides one at its root ([LocalNavigator]).
 */
@Stable
interface BloomNavigator {
  /**
   * The path of the route in front, as expo-router's `usePathname()`: from `/`, segments filled
   * in, no query, fragment, group segment (`(app)`) or trailing slash.
   */
  val pathname: String

  /** Puts `path` in front of the stack (expo-router's `router.push`). */
  fun push(path: String)

  /** Puts `path` in place of the route in front, which Back no longer returns to (`router.replace`). */
  fun replace(path: String)

  /** Takes the route in front off the stack; `false` when it is the last one. */
  fun back(): Boolean
}

/** No navigator (a preview, a test host): the root, and every move does nothing. */
private object NoNavigator : BloomNavigator {
  override val pathname: String get() = "/"
  override fun push(path: String) {}
  override fun replace(path: String) {}
  override fun back(): Boolean = false
}

/** Whether this is no navigator ([NoNavigator]: a view drawn outside any). */
internal val BloomNavigator.isNone: Boolean get() = this === NoNavigator

/** The navigator a view is drawn in; outside any, [NoNavigator]. */
val LocalNavigator = staticCompositionLocalOf<BloomNavigator> { NoNavigator }

/** `scheme:` (`https://…`, `mailto:…`) or `//host`: a link opened outside the app, never pushed. */
internal fun isExternalPath(path: String): Boolean =
  path.startsWith("//") || Regex("^[A-Za-z][A-Za-z0-9+.-]*:").containsMatchIn(path)

/** The pathname of an app path: no query or fragment, no group segment, from `/`, no trailing `/`. */
internal fun pathnameOf(path: String): String {
  val bare = path.substringBefore('#').substringBefore('?')
  val segments = bare.split('/').filter { it.isNotEmpty() && !(it.startsWith("(") && it.endsWith(")")) }
  return "/" + segments.joinToString("/")
}

/**
 * A navigator over a stack of paths, in snapshot state: a view that reads [pathname] draws again
 * when the route in front changes. Moves are posted to the main thread's next turn, so a
 * `Redirect` in a screen's first frame replaces it once the frame is done (expo-router waits for
 * its navigator to mount), never mid-composition. A link with a scheme goes to [openExternal].
 */
class BloomPathNavigator(
  initial: String = "/",
  private val openExternal: (String) -> Unit = {},
) : BloomNavigator {
  private val stack = mutableStateListOf(initial)
  private val main = Handler(Looper.getMainLooper())

  /** The stack's paths, the root first (what the host draws its screens from). */
  val paths: List<String> get() = stack

  override val pathname: String get() = pathnameOf(stack.last())

  override fun push(path: String) {
    if (isExternalPath(path)) return openExternal(path)
    main.post { stack.add(path) }
  }

  override fun replace(path: String) {
    if (isExternalPath(path)) return openExternal(path)
    main.post { stack[stack.lastIndex] = path }
  }

  override fun back(): Boolean {
    if (stack.size <= 1) return false
    main.post { if (stack.size > 1) stack.removeAt(stack.lastIndex) }
    return true
  }
}

/**
 * A navigator over an app's own stack (the `Navigation` a .bloom app emits), so `pathname` and
 * `Redirect` follow what is on screen: [href] is the route in front as a path, read from snapshot
 * state so a view reading `pathname` draws again; [pushPath] and [replacePath] open an app path
 * (as a deep link does). Moves are posted to the main thread's next turn, and a link with a scheme
 * goes to [openExternal], as in [BloomPathNavigator].
 */
class BloomRouteNavigator(
  private val href: () -> String,
  private val pushPath: (String) -> Unit,
  private val replacePath: (String) -> Unit,
  private val backOne: () -> Boolean,
  private val openExternal: (String) -> Unit = {},
) : BloomNavigator {
  private val main = Handler(Looper.getMainLooper())

  override val pathname: String get() = pathnameOf(href())

  override fun push(path: String) {
    if (isExternalPath(path)) return openExternal(path)
    main.post { pushPath(path) }
  }

  override fun replace(path: String) {
    if (isExternalPath(path)) return openExternal(path)
    main.post { replacePath(path) }
  }

  override fun back(): Boolean = backOne()
}

/** A [BloomPathNavigator] kept across recompositions, opening external links with the platform's handler. */
@Composable @androidx.compose.ui.UiComposable
fun rememberPathNavigator(initial: String = "/"): BloomPathNavigator {
  val uri = LocalUriHandler.current
  return remember { BloomPathNavigator(initial) { href -> runCatching { uri.openUri(href) } } }
}
