// BloomUI's navigation on Compose (stdlib/Bloom/Navigation.bloom; ADR 0004's native host): the
// app's `NavigationStack(root:tabs:sheets:) { route in … }` as a stack of routes the runtime owns,
// with no React Native and no Navigation library in between.
//
// - `push(route)` slides the route's screen in over the one in front (a `sheets:` route rises as a
//   sheet instead); `dismiss()` and the platform's Back (predictive on Android 14+) take it away;
//   `replace(route)` swaps the screen in front.
// - With `tabs:`, the root is the tab bar's pages; a tab's route pushed selects it.
// - A screen under another stays composed, so its `@State`, its lists' scroll and its loaded data
//   are there when it is back in front. Covered pages are unplaced except for the one render
//   layer that a depth transition can reveal on the next interactive Back frame.
//
// - Each `NavigationPanel` gives the stacks in it a history of their own (Back, Forward, go(delta), a serializable history): the panels of a window navigate apart,
//   the system's Back goes to the active panel, and a bare `push(route)` goes to the panel the person last touched (`docs/panel-navigation.mdx`).
//
// SwiftUI's side (the Mac lane) maps one to one: `NavigationStack(path:)` over the same routes,
// `.sheet(item:)` for `sheets:`, `TabView` for `tabs:`.
package so.oxy.bloom.ui

import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.zIndex
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * An enum of the app's screens (`Routable`): the path of each case, as the router's table writes
 * it (`case post(id: String)` is `["post", "42"]`, `/post/42`). The backend writes it for every
 * enum that conforms.
 */
interface Routable {
  val routeSegments: List<String>

  /** Its enum's table, the way back from a path to a route (a deep link). */
  val routeTable: RouteTable? get() = null

  /**
   * `@tab("/@:handle")`: the address of the screen whose tab the case is, its values filled in (`/@pepe`); null for a case that is no tab. The stack
   * moving between two routes with the same one keeps the screen and changes its tab ([TabContent]).
   */
  val routeTabOf: String? get() = null

  /**
   * `@reuse`: the case's screen stays for every address of the case. A push of another address of it over the screen in front is a new step Back returns
   * from, drawn by the same screen with the new values (Compose passes them to the same composables: nothing is composed again).
   */
  val routeReuses: Boolean get() = false
}

/** The screen [route] is a tab of (`@tab`), or null. */
internal fun tabScreenOf(route: Any?): String? = (route as? Routable)?.routeTabOf

/** Whether two routes are the same case of the routes enum (`watch(id: "a")` and `watch(id: "b")`), whatever their values. */
internal fun sameCase(a: Any, b: Any): Boolean = a.javaClass == b.javaClass

/** A case's path segment: its name in kebab-case (`trendGraph` is `trend-graph`). */
fun routeSegment(name: String): String =
  buildString {
    for (c in name) {
      if (c.isUpperCase()) {
        if (isNotEmpty()) append('-')
        append(c.lowercaseChar())
      } else {
        append(c)
      }
    }
  }

/** A `Routable` enum's table: the route a path's segments name (`["post", "42"]`), or null. */
fun interface RouteTable {
  fun route(segments: List<String>): Any?

  /** The route a path's `segments` and its query name: a case's value the path does not hold comes from the query (`/search?q=x`). */
  fun route(segments: List<String>, query: Map<String, String>): Any? = route(segments)
}

/**
 * A tab of a `NavigationStack`: its route, title and icon name. `out T`: a tab of one case (`Route.Notifications`, a subtype of the sealed `Route` an enum
 * with associated values becomes) is a tab of the route type, so `Tab(route: Route.notifications, …).badge(.dot)` fits the stack's `[Tab<Route>]` beside the others.
 */
class Tab<out T>(
  val route: T,
  val title: String,
  val icon: String,
  val marker: TabBadge? = null,
  val action: (() -> Unit)? = null,
  val picture: DestinationAvatar? = null,
  val reselect: (() -> Unit)? = null,
) {
  /** `Tab(...).badge(.dot)`: the tab with a badge on it (`null` takes it off). */
  fun badge(badge: TabBadge?): Tab<T> = Tab(route, title, icon, badge, action, picture, reselect)

  /** `Tab(...).onSelect { }`: a press runs [action] instead of selecting the tab (a signed-out reader's Profile opens the sign-in in place). */
  fun onSelect(action: () -> Unit): Tab<T> = Tab(route, title, icon, marker, action, picture, reselect)

  /** `Tab(...).onReselect { }`: a press on the tab already in front, at its root, runs [action] (the screen back to its top, read again). */
  fun onReselect(action: () -> Unit): Tab<T> = Tab(route, title, icon, marker, this.action, picture, action)

  /** `Tab(...).avatar(DestinationAvatar(url:name:))`: a person's picture in the glyph's place (`null` gives the glyph back). */
  fun avatar(picture: DestinationAvatar?): Tab<T> = Tab(route, title, icon, marker, action, picture, reselect)
}

/**
 * A person's picture in a destination's glyph place (the standard library's `DestinationAvatar`: an app's Profile, the reader's own avatar), a tab's or a
 * sidebar row's: Bloom's [Avatar], round, as big as the glyph. [url] is the picture; without one the initial of [name]; with neither Bloom's person glyph.
 * [loading] while the person is still being read: a skeleton disc.
 */
data class DestinationAvatar(val url: String?, val name: String? = null, val loading: Boolean = false)

/** A [DestinationAvatar] filling the glyph's box it is drawn in (a tab of the bar): the skeleton disc while it loads, else Bloom's avatar. */
@Composable @androidx.compose.ui.UiComposable
fun DestinationAvatarGlyph(avatar: DestinationAvatar, modifier: Modifier = Modifier) {
  androidx.compose.foundation.layout.BoxWithConstraints(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
    val side = minOf(maxWidth, maxHeight)
    if (avatar.loading) Skeleton("circle", modifier = Modifier.size(side))
    else Avatar(avatar.url, side, name = avatar.name)
  }
}

/** A screen on the stack: its route, the key its saved state is held by, and how far it is out. */
@Stable
internal class RouteEntry(route: Any, val key: Long, val sheet: Boolean, shown: Boolean, val historyKey: String? = null) {
  /**
   * The route it draws: another tab of its screen (`@tab`), another address of its case pushed (`@reuse`) or replaced takes its place, the screen staying
   * and drawing the new values.
   */
  var route by mutableStateOf(route)

  // Restoring history or opening a deep link must not lay out an unseen predecessor.
  val pushedOverPage = !shown && !sheet

  /** The routes it showed before the one in front (tabs of its screen, addresses of a `@reuse` case), the latest last: Back returns to them before it takes the screen away. */
  val routesBefore = mutableStateListOf<Any>()

  /** 0: in front, at rest. 1: fully dismissed. */
  val out = Animatable(if (shown) 0f else 1f)

  /** Going away: no longer the screen Back or `dismiss()` takes. */
  var leaving by mutableStateOf(false)

  /** Opened with [present]: what its awaiter is answered with, `null` when it goes any way but [complete]. */
  internal var presented: kotlinx.coroutines.CompletableDeferred<Any?>? = null
}

/**
 * One screen of a history: its [key] is unique in the history (a screen's saved state is kept by it) and its [path] is the address the app's routes name (`/post/42`),
 * so a history is plain data a host can save and give back.
 */
@Immutable
data class HistoryEntry(val key: String, val path: String)

/** The history of one stack: its entries, oldest first, and the place of the screen in front. Back moves the place down, Forward up; a push throws away what is ahead. */
@Immutable
data class NavigationHistory(val entries: List<HistoryEntry>, val index: Long)

/** What a [NavigationPanel] tells the stacks drawn in it: its name, whether it is the active one, where it starts, and how the host keeps and opens histories. */
@Stable
class PanelHost internal constructor(val id: String) {
  internal var active: () -> Boolean = { true }
  internal var source: String? = null
  internal var state: (() -> NavigationHistory?)? = null
  internal var onChange: ((NavigationHistory) -> Unit)? = null
  internal var openPanel: ((String) -> Unit)? = null
  /** The scroll places a host keeps (`NavigationPanel`'s `scroll:` and `onScroll:`); a stack here keeps each screen's saved state by entry, so neither is read yet. */
  internal var scroll: (() -> Map<String, List<Long>>?)? = null
  internal var onScroll: ((Map<String, List<Long>>) -> Unit)? = null
}

/** A screen Back left, which Forward brings back. */
internal class Ahead(val route: Any, val historyKey: String, val sheet: Boolean)

/** The navigation a `NavigationStack` draws: the tab in front, and the screens pushed over it. */
@Stable
class Navigator internal constructor(
  internal val root: Any,
  tabs: List<Tab<*>>,
  internal val sheetRoutes: List<Any>,
  internal val panel: PanelHost? = null,
  private val relatedRoutes: List<Any> = emptyList(),
  // `beside:`: routes drawn beside the screen that opened them where there is room for both, else pushed over it.
  private val besideRoutes: List<Any> = emptyList(),
) {
  /** The tabs as the app last drew them: a tab's route may carry values and change (the reader's own profile once the session says who it is). */
  internal var tabs by mutableStateOf(tabs)
  internal var selected by mutableStateOf<Any>(tabs.firstOrNull()?.route ?: root)

  /**
   * The app's other places (`destinations:`, the ones its own sidebar opens): pushed again while one is held under the screen in front, it comes back as it
   * was left, the screens over it gone, as a tab's page does; anywhere else it is pushed as any route.
   */
  internal var destinations: List<Any> = emptyList()

  /**
   * The tabs the stack is drawn with now: a tab whose route changed in its place is that route, and stays selected if it was (`Tab(route:
   * Route.profile(handle: me))` once `me` is known).
   */
  internal fun updateTabs(now: List<Tab<*>>) {
    val before = tabs
    if (before.map { it.route } == now.map { it.route }) {
      tabs = now
      return
    }
    val at = before.indexOfFirst { it.route == selected }
    tabs = now
    if (at >= 0 && at < now.size) selected = now[at].route!!
  }

  /** The screen at the foot of the stack: the root, or (a panel that starts from a `source`) the route that path names. */
  internal var base by mutableStateOf<Any>(root)

  /** A screen at the foot (the base, a tab's page) showing another of its tabs (`@tab`): the tab it shows, by the route it is drawn for. */
  internal val footTabs = mutableStateMapOf<Any, Any>()

  /** The tabs the screen at the foot showed before the one in front, the latest last: what Back returns to there. */
  internal val footTabsBefore = mutableStateListOf<Any>()

  /** The foot's route: the base, or the tab bar's page in front. */
  private val foot: Any get() = if (tabs.isEmpty()) base else selected

  /** The route the screen at [route]'s place shows: another of its tabs, or itself. */
  internal fun shown(route: Any): Any = footTabs[route] ?: route

  /**
   * Whether `route` is shown by the screen in front, which stays: another tab of it (`@tab`), or another address of its case when the case reuses its screen
   * (`@reuse`, the screen pushed over the foot). With [step] the route it showed is a step Back returns to (a push); without, it is gone (a replace:
   * a tab chosen in place, which Back never walks through).
   */
  private fun showInPlace(route: Any, step: Boolean = true): Boolean {
    val top = top()
    if (top != null && !top.sheet && (route as? Routable)?.routeReuses == true && sameCase(top.route, route)) {
      if (top.route != route) {
        if (step) top.routesBefore.add(top.route)
        top.route = route
      }
      return true
    }
    val screen = tabScreenOf(route) ?: return false
    if (top != null) {
      if (top.sheet || tabScreenOf(top.route) != screen) return false
      if (top.route != route) {
        if (step) top.routesBefore.add(top.route)
        top.route = route
      }
      return true
    }
    val now = shown(foot)
    if (tabScreenOf(now) != screen) return false
    if (now != route) {
      if (step) footTabsBefore.add(now)
      if (route == foot) footTabs.remove(foot) else footTabs[foot] = route
    }
    return true
  }

  /** Back to the route the screen in front showed before (a tab of it, an address of its `@reuse` case), when it showed one. */
  private fun tabBack(): Boolean {
    val top = top()
    if (top != null) {
      val before = top.routesBefore.removeLastOrNull() ?: return false
      top.route = before
      return true
    }
    val before = footTabsBefore.removeLastOrNull() ?: return false
    if (before == foot) footTabs.remove(foot) else footTabs[foot] = before
    return true
  }

  /** Whether Back goes to a route before in the screen in front (a tab, an address of its `@reuse` case), rather than taking a screen away. */
  internal val backIsTab: Boolean get() = top()?.routesBefore?.isNotEmpty() ?: footTabsBefore.isNotEmpty()
  internal val entries = mutableStateListOf<RouteEntry>()
  internal val ahead = mutableStateListOf<Ahead>()
  internal var scope: CoroutineScope? = null

  /**
   * Whether the stack is drawn in the TV host (`LocalTv`, `docs/tv.mdx` §4): a screen pushed there fades in over the one under it on the
   * `fade` motion and out on `dismiss`, a TV app's way (a video opened from a shelf), never sliding from the side.
   */
  internal var tv = false
  internal var depthMotion = false
  internal var reducedMotion = false

  /** How a screen comes in and goes: a TV's fades, else the push's springs. */
  internal val enter: androidx.compose.animation.core.AnimationSpec<Float> get() = if (tv) TvMotion.fade else ENTER
  internal val exit: androidx.compose.animation.core.AnimationSpec<Float> get() = if (tv) TvMotion.dismiss else EXIT

  /** Whether the stack is drawn now (a panel or page that was taken away is not a target of anything). */
  internal var attached = false
  private var nextKey = 1L

  /** The history's name for what it holds: scopes the keys of a panel's entries. */
  private val scopeId get() = panel?.id ?: "page"

  private fun keyOf(entry: RouteEntry) = entry.historyKey ?: "$scopeId-${entry.key}"

  /** Whether Back and the platform's gesture are this stack's: a panel's while it is the active one, the page's while no panel is. */
  internal fun ownsBack(): Boolean = if (panel != null) panel.active() else Navigation.panels.none { it.panel?.active?.invoke() == true }

  /** Whether Forward has somewhere to go: Back left a screen ahead of the one in front. */
  val canGoForward: Boolean get() = ahead.isNotEmpty()

  /** The address of the screen in front. */
  fun frontPath(): String = href(top()?.route ?: shown(if (tabs.isEmpty()) base else selected))

  /** The history as it stands: the base screen, those pushed over it, and those Back left ahead; the place is the front one. */
  fun snapshot(): NavigationHistory {
    val live = entries.filter { !it.leaving }
    val first = if (tabs.isEmpty()) base else selected
    // The foot's route as it shows now (another of its tabs, `@tab`), read before the list is built: inside `buildList`, `this` is the list.
    val footShown = shown(first)
    val all = buildList {
      add(HistoryEntry("$scopeId-0", href(footShown)))
      live.forEach { add(HistoryEntry(keyOf(it), href(it.route))) }
      ahead.forEach { add(HistoryEntry(it.historyKey, href(it.route))) }
    }
    return NavigationHistory(all, live.size.toLong())
  }

  private fun changed() {
    panel?.onChange?.invoke(snapshot())
  }

  /** The route an address names: the root for `/`, else the one the `Routable` enum's table finds; null for an address that names none. */
  internal fun routeOfPath(path: String): Any? {
    val segments = path.substringBefore('?').substringBefore('#').split('/').filter { it.isNotEmpty() }.map { java.net.URLDecoder.decode(it, "UTF-8") }
    if (segments.isEmpty()) return tabs.firstOrNull()?.route ?: root
    return (root as? Routable)?.routeTable?.route(segments)
  }

  /**
   * Draws `history` instead of what is there, with no animation: its first entry is the base, those up to the place are the screens over it, the rest is ahead.
   * An entry whose address names no route is left out. `notify` tells the panel's host (a history it handed over is not news to it).
   */
  fun restore(history: NavigationHistory, notify: Boolean = false) {
    val routes = history.entries.mapIndexedNotNull { i, e -> routeOfPath(e.path)?.let { Triple(i, e.key, it) } }
    if (routes.isEmpty()) return
    entries.clear()
    ahead.clear()
    val (_, _, first) = routes.first()
    // A page's history whose first screen is not the stack's root (a page opened by its address): the root at the foot, that screen over it with its Back.
    val footed = awayFromRoot(first)
    if (footed) putRootAtFoot() else if (tabs.isEmpty()) base = first else selected = first
    for ((i, key, route) in if (footed) routes else routes.drop(1)) {
      if (i <= history.index.toInt()) entries.add(RouteEntry(route, nextKey++, isSheet(route), shown = true, historyKey = key))
      else ahead.add(Ahead(route, key, isSheet(route)))
    }
    if (notify) changed()
  }

  /** Keep the layers for the shared prefix of two panel histories. A host may
   * trim the forward list when acknowledging Back, or append a new detail.
   * Neither should reconstruct the visible page or interrupt a gesture. */
  internal fun reconcile(held: NavigationHistory) {
    val now = snapshot()
    val next = held.index.toInt()
    val front = now.index.toInt()
    if (held.index < 0 || held.index >= held.entries.size ||
      (0..minOf(front, next)).any { i ->
        val a = now.entries[i]
        val b = held.entries[i]
        if (i == 0) a.path != b.path && !(b.path == "/" && base == root && tabs.isEmpty())
        else a != b
      }) {
      restore(held)
      return
    }
    // A host writing its own history is not a user navigation. Do not echo
    // intermediate indexes back to it, especially while a gesture settles.
    val tail = held.entries.drop(minOf(front, next) + 1).map { e ->
      val route = routeOfPath(e.path) ?: return restore(held)
      Ahead(route, e.key, isSheet(route))
    }
    if (next < front) repeat(front - next) { top()?.let { leave(it, remember = false, notify = false) } }
    ahead.clear()
    ahead.addAll(tail)
    if (next > front) repeat(next - front) { advance(notify = false) }
  }

  /** The screen Back takes away, if any. */
  internal fun top(): RouteEntry? = entries.lastOrNull { !it.leaving }

  /**
   * Whether `route` at the foot of the page's stack would be away from its root: not the root, not a tab's page. Such a screen never sits at the foot: it
   * goes over the root, so it has Back, and Back (with nothing else under it) brings the root, as the original's Back did on a page opened by its address
   * and as a cold start's deep link already opens. A panel's foot is its source, which is its own root.
   */
  private fun awayFromRoot(route: Any): Boolean = panel == null && route != root && tabs.none { it.route == route }

  /** The stack's root at its foot: the first tab, or the root. */
  private fun putRootAtFoot() {
    if (tabs.isEmpty()) base = root else selected = tabs.first().route!!
  }

  /** Whether Back has somewhere to go in this stack: a screen pushed, or a tab other than the first. */
  val canGoBack: Boolean
    get() = top() != null || footTabsBefore.isNotEmpty() || (tabs.isNotEmpty() && selected != tabs.first().route)

  /** A `sheets:` route: one of the listed values, or a case of one listed (`.compose(replyTo:)`). */
  private fun List<Any>.lists(route: Any): Boolean =
    any { it == route || (it !is Enum<*> && sameCase(it, route)) }

  internal fun isRelated(route: Any): Boolean = relatedRoutes.lists(route)
  /** A route `beside:` its opener: a trailing companion where both fit ([besideSideWidth]), else an ordinary pushed screen. */
  internal fun isBeside(route: Any): Boolean = besideRoutes.lists(route)
  private fun isSheet(route: Any): Boolean = sheetRoutes.lists(route) || isRelated(route)

  fun push(route: Any) {
    ahead.clear()
    // A second choice from the same opener replaces its companion. Back still returns to that opener.
    val companion = top()
    if (companion != null && (isRelated(companion.route) && isRelated(route) || isBeside(companion.route) && isBeside(route))) {
      if (companion.route != route) replace(route)
      return
    }
    // Another tab of the screen in front, or another address of its `@reuse` case: shown there, the screen staying (a history step Back returns from).
    if (showInPlace(route)) {
      changed()
      return
    }
    if (tabs.any { it.route == route }) {
      selected = route
      popAll()
      changed()
      return
    }
    if (tabs.isEmpty() && route == root) {
      base = root
      popAll()
      changed()
      return
    }
    // A place of the app held under the screen in front: it comes back as it was, the screens over it gone (a sidebar's Explore pressed from a post
    // opened in Explore), never a second screen of it with its skeleton.
    if (route in destinations) {
      val held = entries.indexOfLast { !it.leaving && !it.sheet && it.route == route }
      if (held >= 0) {
        for (entry in entries.subList(held + 1, entries.size).toList()) if (!entry.leaving) leave(entry, remember = false)
        changed()
        return
      }
    }
    val entry = RouteEntry(route, nextKey++, isSheet(route), shown = scope == null)
    entries.add(entry)
    scope?.launch {
      // The screen is composed and drawn first, at its start (out of sight): the frame that composes it is often long, and an animation
      // that had started would leap past its beginning there (a shared view's move from the feed would show at its end).
      repeat(2) { androidx.compose.runtime.withFrameNanos { } }
      if (!entry.leaving && !entry.out.isRunning && entry.out.value == 1f) entry.out.animateTo(0f, enter)
    }
    changed()
  }

  /** Forward: the screen Back left comes in again, and what is ahead of it stays ahead. */
  fun forward(): Boolean = advance(notify = true)

  private fun advance(notify: Boolean): Boolean {
    val next = ahead.firstOrNull() ?: return false
    ahead.removeAt(0)
    val entry = RouteEntry(next.route, nextKey++, next.sheet, shown = scope == null, historyKey = next.historyKey)
    entries.add(entry)
    scope?.launch { entry.out.animateTo(0f, enter) }
    if (notify) changed()
    return true
  }

  /** `delta` screens along the history (negative is back, `go(-2)` back twice); the ends of the history stop it. */
  fun go(delta: Int) {
    if (delta < 0) repeat(-delta) { if (top() != null) leave(top()!!) }
    else repeat(delta) { if (!forward()) return }
  }

  /**
   * Opens the route `segments` name (a deep link's path, `/post/42`): the root or a tab selected
   * with nothing over it, any other route pushed over the screen in front. False when no route
   * has that path.
   */
  fun open(segments: List<String>, query: Map<String, String> = emptyMap()): Boolean {
    push(routeOf(segments, query) ?: return false)
    return true
  }

  /** The route `segments` name (a path's, `["post", "42"]`): the root, or the first tab, for none; null when no route has that path. */
  fun routeOf(segments: List<String>, query: Map<String, String> = emptyMap()): Any? {
    val first = tabs.firstOrNull()?.route ?: root
    if (segments.isEmpty()) return first
    val route = (root as? Routable)?.routeTable?.route(segments, query) ?: return null
    return if (route == root) first else route
  }

  fun replace(route: Any) {
    // Another tab of the screen in front (`@tab`): shown there, the screen staying, and no step of the history (Back leaves the screen, never
    // walking back through the tabs chosen on it). It drew a new screen in place of the one in front.
    if (showInPlace(route, step = false)) {
      ahead.clear()
      changed()
      return
    }
    val top = top()
    if (top == null) {
      ahead.clear()
      val tab = TabAddresses.tabOf(tabs.map { it.route }, route)
      if (tab >= 0) {
        // Another address of a tab's page (Clips following the reel in front, `/clips/<postId>`): that page shows it in place, the same
        // screen drawing the new values, still a page of the pager with the bar under it; the tab in front stays the one it was. It
        // pushed a screen of its own over the root (the reel's first swipe left the pager for a Clips with Back and no bar).
        footTabs[tabs[tab].route!!] = route
        changed()
        return
      }
      if (awayFromRoot(route) && tabs.isEmpty() && so.oxy.bloom.std.BloomWindow.tv) {
        // A TV's destination (a rail's, `TVShell`): the foot itself, as a TV app's sections are. Back walks its panes back to the rail
        // ([BloomTvHost]'s Back) and then asks before the app closes; it never returns to the root under it.
        base = route
      } else if (awayFromRoot(route)) {
        // In place of the foot: the root under it and the screen over it at once (no slide), so it has Back to the root.
        putRootAtFoot()
        entries.add(RouteEntry(route, nextKey++, isSheet(route), shown = true))
      } else if (tabs.any { it.route == route }) {
        // The tab at its own address again (Clips back at `/clips`).
        footTabs.remove(route)
        selected = route
      } else if (tabs.isEmpty()) base = route
      changed()
      return
    }
    ahead.clear()
    // Another address of the case in front: the same screen at its new address, drawing the new values (Clips following the reel in front); nothing
    // is composed again and its saved state stays.
    if (!top.sheet && sameCase(top.route, route)) {
      top.route = route
      changed()
      return
    }
    val index = entries.indexOf(top)
    top.presented?.complete(null)
    entries[index] = RouteEntry(route, nextKey++, isSheet(route), shown = true)
    changed()
  }

  /** Back: the tab before of the screen in front, else the screen in front away, or the first tab. False when there is nowhere to go. */
  fun back(): Boolean {
    if (tabBack()) {
      changed()
      return true
    }
    val top = top()
    if (top == null) {
      if (tabs.isNotEmpty() && selected != tabs.first().route) {
        selected = tabs.first().route!!
        footTabsBefore.clear()
        return true
      }
      return false
    }
    leave(top)
    return true
  }

  internal fun leave(entry: RouteEntry, remember: Boolean = true, notify: Boolean = true) {
    entry.leaving = true
    // A presented screen that goes any way but `complete` answers its `present` with none.
    entry.presented?.complete(null)
    if (remember) ahead.add(0, Ahead(entry.route, keyOf(entry), entry.sheet))
    if (notify) changed()
    val scope = scope
    if (scope == null) {
      entries.remove(entry)
      return
    }
    scope.launch {
      entry.out.animateTo(1f, exit)
      entries.remove(entry)
    }
  }

  private fun popAll() {
    for (entry in entries.toList()) if (!entry.leaving) leave(entry, remember = false)
  }

  /** Opens `path` in a new panel when the host has a way to; false when it has none. */
  fun openPanel(path: String): Boolean {
    val open = panel?.openPanel ?: return false
    open(path)
    return true
  }

  /** `href(route)`: `/` for the root, else the route's path (`/post/42`). */
  fun href(route: Any): String {
    if (route == root || (tabs.isNotEmpty() && route == tabs.first().route)) return "/"
    val segments = (route as? Routable)?.routeSegments ?: listOf(route.toString())
    // An `@` is the address's own (`/@pepe`, a case's `@route("/@:handle")`), not an escape: `@` stays what it is.
    return segments.joinToString("/", prefix = "/") { java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20").replace("%40", "@") }
  }

  internal companion object {
    val ENTER = spring<Float>(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = Spring.StiffnessMediumLow)
    val EXIT = spring<Float>(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = Spring.StiffnessMedium)
  }
}

/** The navigation in scope: the innermost `NavigationStack` drawn. */
object Navigation {
  @Volatile
  internal var current: Navigator? = null

  /**
   * The page's stack: the outermost drawn outside a panel, in snapshot state, so a root layout around it that reads `pathname` (a TV's
   * rail) draws again as it moves, whatever stack a screen of it draws inside.
   */
  internal var page: Navigator? by mutableStateOf(null)

  /** The stacks drawn in a `NavigationPanel`, in the order they were drawn. */
  internal val panels = mutableListOf<Navigator>()

  /** The stack the person last touched or typed in: where a bare `push(route)` of a handler goes. */
  @Volatile
  internal var used: Navigator? = null

  /** The stack a call that names none belongs to: the one last used, else the active panel's, else the page's. */
  internal fun target(): Navigator? =
    used?.takeIf { it.attached }
      ?: panels.lastOrNull { it.panel?.active?.invoke() == true }
      ?: current
      ?: panels.lastOrNull()

  /** The navigator `push`, `replace` and `dismiss` act on (the host's, for a deep link or a test). */
  val navigator: Navigator? get() = target()

  /** A link that came before any `NavigationStack` was drawn, its path's segments and its query: the first one drawn opens it. */
  @Volatile
  internal var pending: Pair<List<String>, Map<String, String>>? = null

  /**
   * Opens a deep link (the activity's `ACTION_VIEW` data): `https://mention.org/post/42` or
   * `mention://post/42` opens the route whose path is `/post/42`, with the link's query
   * (`mention://videos?postId=42` gives the route its `postId`, and its redirect the post). Before
   * the app's stack is drawn (a cold start), the stack opens it, query and all, as it starts.
   * False when the stack has no such route.
   */
  fun open(uri: android.net.Uri): Boolean {
    // The return of a sign-in the app waits for (`Browser.openAuthSession`): the screen that asked gets it, no route opens.
    if (BloomAuthSession.take(uri)) return true
    val segments = segments(uri)
    val query = query(uri)
    val nav = panels.lastOrNull { it.panel?.active?.invoke() == true } ?: current
    if (nav == null) {
      pending = segments to query
      return true
    }
    return nav.open(segments, query)
  }

  /** A link's query, each name with its first value decoded (`?postId=42&mediaIndex=1`); none for an opaque URI (`mailto:`), which has no query. */
  fun query(uri: android.net.Uri): Map<String, String> =
    if (uri.isOpaque) emptyMap() else uri.queryParameterNames.associateWith { uri.getQueryParameter(it).orEmpty() }

  /**
   * A link's path, its segments decoded; a custom scheme's authority is its first (`mention://post/42`, `gemies://@pepe`: the authority is
   * `@pepe`, which `Uri.getHost()` would read as the user info's empty name and the host `pepe`, losing the `@`).
   */
  fun segments(uri: android.net.Uri): List<String> {
    val path = uri.pathSegments.orEmpty()
    val scheme = uri.scheme?.lowercase()
    val authority = uri.authority
    return if (scheme != "https" && scheme != "http" && !authority.isNullOrEmpty()) listOf(authority) + path else path
  }
}

/** Whether the screen this is drawn in is the one in front (a covered screen is not). */
val LocalRouteInFront = staticCompositionLocalOf { true }

/**
 * Goes to `route`: pushed, or presented when it is one of the stack's `sheets:`. `transition` is accepted and Android plays its own push for every
 * one: a `.sweep` is drawn on the web alone (`runtime/web/src/sweep.ts`, docs/sweep-transition.md).
 */
fun push(route: Any, @Suppress("UNUSED_PARAMETER") transition: NavigationTransition = NavigationTransition__automatic) {
  Navigation.target()?.push(route)
}

/** Goes to `route` in place of the screen in front, with `transition` as [push] takes it. */
fun replace(route: Any, @Suppress("UNUSED_PARAMETER") transition: NavigationTransition = NavigationTransition__automatic) {
  Navigation.target()?.replace(route)
}

/** How a navigation's screen change is drawn (`NavigationTransition.kind`): Bloom's own, or a sweep. */
enum class NavigationTransitionKind { automatic, sweep }

/** Where a sweep comes from: a side of the screen (`leading`/`trailing` follow the writing), or a ring out of the pressed control. */
enum class SweepEdge { top, bottom, leading, trailing, center }

/** How the screen changes on one navigation (`push(route, transition:)`); the standard library's `NavigationTransition`. */
data class NavigationTransition(
  val kind: NavigationTransitionKind = NavigationTransitionKind.automatic,
  val from: SweepEdge = SweepEdge.top,
)

/** `NavigationTransition.automatic`: the standard library's static members are top-level here, named `Type__member` (as `TabBadge__dot`). */
val NavigationTransition__automatic: NavigationTransition get() = NavigationTransition()

/** `NavigationTransition.sweep(from: .bottom)`. */
fun NavigationTransition__sweep(from: SweepEdge = SweepEdge.top): NavigationTransition =
  NavigationTransition(NavigationTransitionKind.sweep, from)

/**
 * `push(href: "/p/42")`, `replace(href:)`: goes to an address as expo-router's router does, from a view or from any function. A path the app has a route
 * for opens that route in the stack a bare `push(route)` goes to, pushed over the screen in front (or in its place); a URL with a scheme or `//host`
 * opens outside the app, as `@Environment(\.openURL)` does. A path no route names opens nothing (the DOM opens it as a page of its own site).
 */
fun navigationAddress(href: String, replacing: Boolean = false) {
  if (href.isEmpty()) return
  if (isExternalPath(href)) {
    // Another site in the in-app browser, the app's own addresses at their route, other schemes in the system's apps (`Links.kt`).
    BloomLinks.open(so.oxy.bloom.std.BloomPlatform.context, href)
    return
  }
  val nav = Navigation.target() ?: return
  val address = href.substringBefore('#')
  val decode = { text: String -> runCatching { java.net.URLDecoder.decode(text.replace("+", "%2B"), "UTF-8") }.getOrDefault(text) }
  val segments = address.substringBefore('?').split('/').filter { it.isNotEmpty() && !(it.startsWith("(") && it.endsWith(")")) }.map(decode)
  val query = address.substringAfter('?', "").split('&').filter { it.isNotEmpty() }.associate { pair ->
    decode(pair.substringBefore('=').replace("+", " ")) to decode(pair.substringAfter('=', "").replace("+", " "))
  }
  // A local panel may expose fewer destinations than its host application.
  val target = if (nav.panel != null && nav.routeOf(segments, query) == null) Navigation.page ?: nav else nav
  val route = target.routeOf(segments, query) ?: return
  if (replacing) target.replace(route) else target.push(route)
}

/**
 * `href` with `params` as Expo Router writes the URL a route pushes (the DOM's `routeHref`): each `[name]` segment is its param
 * (`[...name]`, a list, each item a segment), a `(group)` segment is no part of the path, and the params left over are the query.
 */
fun routeHref(href: String, params: Map<String, Any?> = emptyMap()): String {
  val left = LinkedHashMap(params.filterValues { it != null })
  val hashAt = href.indexOf('#')
  val hash = if (hashAt == -1) "" else href.substring(hashAt)
  val beforeHash = if (hashAt == -1) href else href.substring(0, hashAt)
  val queryAt = beforeHash.indexOf('?')
  val path = if (queryAt == -1) beforeHash else beforeHash.substring(0, queryAt)
  val query = if (queryAt == -1) "" else beforeHash.substring(queryAt + 1)
  val encode = { text: String -> java.net.URLEncoder.encode(text, "UTF-8").replace("+", "%20") }
  val segments = path.split('/').flatMap { segment ->
    if (segment.length > 2 && segment.startsWith("(") && segment.endsWith(")")) return@flatMap emptyList()
    val dynamic = Regex("^\\[(\\.\\.\\.)?([^\\]]+)\\]$").find(segment) ?: return@flatMap listOf(segment)
    val name = dynamic.groupValues[2]
    val value = left.remove(name) ?: return@flatMap listOf(segment)
    val values = if (dynamic.groupValues[1].isNotEmpty() && value is List<*>) value else listOf(value)
    values.map { encode(it.toString()) }
  }
  val pairs = query.split('&').filter { it.isNotEmpty() }.toMutableList()
  for ((name, value) in left) pairs.add("${encode(name)}=${encode(value.toString())}")
  val rest = pairs.joinToString("&")
  return "${segments.joinToString("/").ifEmpty { "/" }}${if (rest.isEmpty()) "" else "?$rest"}$hash"
}

/** `navigate("/p/[id]", id: 42, replace:)`'s press: the address `routeHref` writes, opened as `push(href:)` opens one. */
fun navigateAddress(href: String, params: Map<String, Any?> = emptyMap(), replacing: Boolean = false) {
  navigationAddress(routeHref(href, params), replacing)
}

/** Back to the screen under this one (or closes the sheet in front). */
fun dismiss() {
  Navigation.target()?.back()
}

/**
 * `canDismiss()`: whether [dismiss] has somewhere to go back to in the stack in front: a screen under this one, a tab other than the
 * first, or a tab chosen on the screen in front ([Navigator.canGoBack]). A screen that closes itself (a composer's ✕) pops when it can and
 * otherwise goes home in its place; the standard library declared it and only the web drew it.
 */
fun canDismiss(): Boolean = Navigation.target()?.canGoBack ?: false

/** The screens opened with [present] and not answered yet, each with its stack, the latest last. */
private val presentedEntries = mutableListOf<Pair<Navigator, RouteEntry>>()

/**
 * `present(route)`: opens `route` as [push] does (its sheet when the stack lists it in `sheets:`) and returns the value its screen completes with ([complete]),
 * or null once the screen goes another way (Back, a drag, the scrim, `dismiss()`, a replace). The value's type is the one the call is given
 * (`val files: List<FileRef>? = present(Route.FilePicker)`). A route the stack shows without opening a screen over the one in front (a tab chosen, the root) returns null at once.
 */
suspend fun <R, T> present(route: R): T? {
  val nav = Navigation.target() ?: return null
  val before = nav.top()
  nav.push(route as Any)
  val entry = nav.top()
  if (entry == null || entry === before) return null
  val done = kotlinx.coroutines.CompletableDeferred<Any?>()
  entry.presented = done
  presentedEntries.add(nav to entry)
  return try {
    @Suppress("UNCHECKED_CAST")
    (done.await() as T?)
  } finally {
    presentedEntries.removeAll { it.second === entry }
  }
}

/** Inside a screen opened with [present]: closes it (and anything over it), back to the screen under it, and its `present` returns [value]. With none open, [dismiss]. */
fun <T> complete(value: T) {
  val (nav, entry) = presentedEntries.lastOrNull { !it.second.leaving } ?: return dismiss()
  presentedEntries.removeAll { it.second === entry }
  entry.presented?.complete(value)
  entry.presented = null
  while (true) {
    val top = nav.top() ?: break
    nav.leave(top)
    if (top === entry) break
  }
}

/** Forward to the screen Back left, in the stack this is called from; nothing when there is none. */
fun goForward() {
  Navigation.target()?.forward()
}

/** `delta` screens along the stack's history: `go(-2)` is back twice, `go(1)` forward once. */
fun go(delta: Long) {
  Navigation.target()?.go(delta.toInt())
}

/** Whether [goForward] has somewhere to go. */
fun canGoForward(): Boolean = Navigation.target()?.canGoForward ?: false

/** The history of the stack this is called from, as plain data to save. */
fun navigationHistory(): NavigationHistory = Navigation.target()?.snapshot() ?: NavigationHistory(listOf(HistoryEntry("page-0", "/")), 0L)

/** Opens `route` in a new panel of the host (a Deck's); false, and nothing opened, when the stack has no host that can. */
fun openInNewPanel(route: Any): Boolean {
  val nav = Navigation.target() ?: return false
  return nav.openPanel(nav.href(route))
}

/** The address of `route` (`"/post/42"`). */
fun href(route: Any): String = Navigation.target()?.href(route) ?: "/"

/** The stack a view is drawn in: what its `NavigationLink`s and its Back belong to, whichever stack the person touched last. */
internal val LocalStackNavigator = staticCompositionLocalOf<Navigator?> { null }

/** The panel a view is drawn in (`NavigationPanel`), null outside any: the stacks inside keep a history of their own. */
internal val LocalPanelHost = staticCompositionLocalOf<PanelHost?> { null }

/**
 * `NavigationPanel(id:, active:, …) { content }`: every `NavigationStack` drawn in [content] keeps a history of its own (its screens, Back, Forward, go, saved
 * state), so the panels of a window navigate apart; without a panel a stack is the page's own. The [active] panel is the one the system's Back goes to. [state] is a
 * history the host owns (the stack draws what it holds, [onChange] asks it to change); without it the panel keeps its own and [onChange] still tells the host. [source]
 * is the path the stack starts from when it has no history; [openPanel] opens a path in a new panel (`NavigationLink(…, newPanel: true)`, `openInNewPanel`).
 * [scroll] and [onScroll] are the DOM's scroll places a host keeps by entry; a stack here holds each screen's saved state by entry and reads neither yet.
 */
@Composable @androidx.compose.ui.UiComposable
fun NavigationPanel(
  id: String,
  active: (() -> Boolean)? = null,
  source: String? = null,
  state: (() -> NavigationHistory?)? = null,
  onChange: ((NavigationHistory) -> Unit)? = null,
  openPanel: ((String) -> Unit)? = null,
  scroll: (() -> Map<String, List<Long>>?)? = null,
  onScroll: ((Map<String, List<Long>>) -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val host = remember(id) { PanelHost(id) }
  val inFront = LocalBackInFront.current
  // The host itself is stable. A skipped stack still has to observe changes to
  // an enclosing panel's selection or to the layer owning the back gesture.
  val latestActive = rememberUpdatedState(active)
  val latestFront = rememberUpdatedState(inFront)
  val latestState = rememberUpdatedState(state)
  host.active = { latestFront.value && (latestActive.value?.invoke() ?: true) }
  host.source = source
  host.state = { latestState.value?.invoke() }
  host.onChange = onChange
  host.openPanel = openPanel
  host.scroll = scroll
  host.onScroll = onScroll
  CompositionLocalProvider(LocalPanelHost provides host) { Box(modifier) { content() } }
}

/**
 * `NavigationLink(route) { content }`: [content] that goes to [route] when it is pressed (`push(route)`: pushed, or presented when the route is one of
 * the stack's `sheets:`), on the stack the link is drawn in. With [newPanel] it opens in a new panel of the host instead (a `NavigationPanel`'s `openPanel`), and
 * pushes here when the host has none. It is a pressable with the look of a toolbar button's press (a small scale and dimming while it is held, drawn in the layer),
 * and one node to a screen reader, announced as a button, and as the current page while its route is the screen in front. [route] is any route: a view that is
 * generic over it knows no `Routable` of the app's.
 */
@Composable @androidx.compose.ui.UiComposable
fun NavigationLink(route: Any, modifier: Modifier = Modifier, newPanel: Boolean = false, content: @Composable () -> Unit) {
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  val own = LocalStackNavigator.current
  val current = own != null && own.href(route) == own.frontPath()
  Box(
    modifier
      .pressedLook { pressed }
      .semantics { if (current) stateDescription = "Current page" }
      .clickable(interactionSource = source, indication = null, role = androidx.compose.ui.semantics.Role.Button) {
        val nav = own ?: Navigation.target()
        if (!(newPanel && nav?.openPanel(nav.href(route)) == true)) nav?.push(route)
      },
  ) { content() }
}

/**
 * `NavigationStack(root:tabs:sheets:) { route in … }`: `root` (or, with `tabs:`, the tab in front
 * over a bottom bar), each route pushed over it drawn by `content`, Back and `dismiss()` taking
 * them away.
 */
@Composable @androidx.compose.ui.UiComposable
fun <T : Any> NavigationStack(
  root: T,
  tabs: List<Tab<T>> = emptyList(),
  sheets: List<T> = emptyList(),
  // A compact stack presents a related route in its own sheet over the retained screen.
  related: List<T> = emptyList(),
  // Routes drawn as a trailing companion beside their opener where both fit (the beside sheet's rule), else pushed over it (`beside:`).
  beside: List<T> = emptyList(),
  // The app's other places (`destinations:`): pushed again while held in the stack, one comes back as it was.
  destinations: List<T> = emptyList(),
  // The bar's primary action (`action:`): the app's view, Bloom's FAB, beside the tabs; it folds with the bar.
  action: (@Composable () -> Unit)? = null,
  tabBarStyle: BottomBarStyle = BottomBarStyle.glass,
  modifier: Modifier = Modifier,
  // The page before the first tab (`leading:`, a camera before Home) and whether it is settled open (`leadingOpen:`).
  leading: (@Composable () -> Unit)? = null,
  leadingOpen: so.oxy.bloom.std.Binding<Boolean>? = null,
  depthMotion: Boolean = false,
  content: @Composable (T) -> Unit,
) {
  val scope = rememberCoroutineScope()
  val host = LocalPanelHost.current
  val nav = remember {
    Navigator(root, tabs, sheets, host, related, beside).also { created ->
      if (host == null) {
        // A cold start's deep link, opened before the first frame (no animation in).
        Navigation.pending?.let { (segments, query) ->
          Navigation.pending = null
          created.open(segments, query)
        }
      } else {
        // A panel starts from the history its host holds, else from its source, else from the root.
        val held = host.state?.invoke()
        if (held != null) created.restore(held)
        else host.source?.let { path -> created.routeOfPath(path)?.let { route -> if (route != root) created.base = route } }
      }
    }
  }
  nav.scope = scope
  nav.tv = LocalTv.current
  nav.depthMotion = depthMotion
  nav.reducedMotion = Environment.accessibilityReduceMotion
  // The tabs as drawn now: a tab's route that changed (the reader's own profile once known) replaces the one the stack started with.
  SideEffect { nav.updateTabs(tabs) }
  nav.destinations = destinations
  DisposableEffect(nav) {
    nav.attached = true
    if (host == null) {
      val outer = Navigation.current
      Navigation.current = nav
      if (Navigation.page == null) Navigation.page = nav
      onDispose {
        nav.attached = false
        if (Navigation.used === nav) Navigation.used = null
        if (Navigation.current === nav) Navigation.current = outer
        if (Navigation.page === nav) Navigation.page = null
      }
    } else {
      Navigation.panels.add(nav)
      onDispose {
        nav.attached = false
        Navigation.panels.remove(nav)
        if (Navigation.used === nav) Navigation.used = null
      }
    }
  }
  // A history the host owns is drawn as it changes it (no news to the host).
  val held = host?.state?.invoke()
  LaunchedEffect(nav, held) {
    if (held != null) nav.reconcile(held)
  }
  // The platform's Back. A pushed screen or a sheet follows the predictive gesture; let go, it
  // leaves; cancelled, it slides back in.
  PredictiveBackHandler(enabled = nav.canGoBack && nav.ownsBack()) { progress ->
    val top = nav.top()
    // Back to a tab before of the screen in front: the screen stays, its tab changes once the gesture is let go.
    if (top == null || nav.backIsTab) {
      progress.collect {}
      nav.back()
      return@PredictiveBackHandler
    }
    ScreenBack(nav, top).follow(progress) { nav.leave(top) }
  }
  // The stack the person touches or types in is the one a bare `push(…)` reaches; each stack is a group of its own to a screen reader.
  val touched = Modifier
    .pointerInput(nav) {
      awaitPointerEventScope {
        while (true) {
          val event = awaitPointerEvent(PointerEventPass.Initial)
          if (event.type == PointerEventType.Press) Navigation.used = nav
        }
      }
    }
    .onPreviewKeyEvent {
      Navigation.used = nav
      false
    }
  val holder = rememberSaveableStateHolder()
  // The same `draw` and `saved` across the stack's recompositions (a push, a tab chosen, the app's root drawn again): the tab pages and
  // the pushed screens they reach then skip, where a new lambda at each recomposition drew every kept page again (40 ms a push on
  // Mention: Home's feed, Clips and the profile recomposed for a change none of them read). The app's `content` is read through its
  // latest value, so a new one still draws.
  val latestContent by rememberUpdatedState(content)
  @Suppress("UNCHECKED_CAST")
  val draw: @Composable (Any) -> Unit = remember { { route -> latestContent(route as T) } }
  val saved: @Composable (Any, @Composable () -> Unit) -> Unit = remember(holder) { { key, inner -> holder.SaveableStateProvider(key, inner) } }
  // The views the stack's screens share (`.sharedElement`): a pushed screen's moves from the one under it (`SharedElements.kt`).
  val shared = remember(nav) {
    SharedElements { key ->
      val at = nav.entries.indexOfFirst { it.key == key }
      when {
        at < 0 -> null
        at == 0 -> SharedElements.BASE
        else -> nav.entries[at - 1].key
      }
    }
  }
  val baseLayer = remember(nav) { SharedLayer(SharedElements.BASE, { 0f }) }
  // The app's one bottom toolbar (the toolbar contract §10): the stack owns it and its channel, each route's screen tells its mode, and the
  // toolbar morphs to the mode of the route in front. A stack drawn in a screen of another, with no tabs of its own, speaks through the outer
  // one: its screens are that route's.
  val outerToolbar = LocalBottomToolbarHost.current
  val ownsToolbar = !(outerToolbar.stack && tabs.isEmpty())
  val toolbar = if (ownsToolbar) remember(nav) { BottomToolbarHost(stack = true) } else outerToolbar
  // The host around it hears what its screen in front asks (a shell's footer around the stack steps aside for a full-screen route).
  if (ownsToolbar) {
    DisposableEffect(outerToolbar, toolbar) {
      outerToolbar.inner.add(toolbar)
      onDispose { outerToolbar.inner.remove(toolbar) }
    }
  }
  if (ownsToolbar) {
    toolbar.front = remember(nav, tabs.isEmpty()) {
      {
        val top = nav.top()
        when {
          top != null -> ToolbarFront(top.key, sheet = top.sheet)
          tabs.isEmpty() -> ToolbarFront(ROOT_TOOLBAR, sheet = false)
          else -> ToolbarFront(tabToolbar(nav.selected), sheet = false)
        }
      }
    }
  }
  val density = androidx.compose.ui.platform.LocalDensity.current
  val tabsChrome = remember(nav, density.density) { TabsChrome(density.density) }
  // A pushed page has its own scroll history, independent of the tab beneath it.
  val pageFold = remember(nav.top()?.key, density.density) { BarFold(density.density) }
  CompositionLocalProvider(
    LocalStackNavigator provides nav,
    LocalSharedElements provides shared,
    LocalBottomToolbarHost provides toolbar,
    LocalBottomToolbarInset provides toolbar.inset,
  ) {
  StackFrame(modifier.then(touched).semantics { isTraversalGroup = true }.fillMaxSize(), related.isNotEmpty() || beside.isNotEmpty()) { roomy, width ->
    // A `beside:` route in front, with room for its opener and itself (the beside sheet's rule, [besideSideWidth]): drawn as the trailing
    // companion, its opener shrunk beside it. Without room it is an ordinary pushed screen over its opener.
    val sideWidth = if (roomy) besideSideWidth(width, LocalDeckGap.current) else null
    val companion = if (sideWidth != null) nav.entries.indexOfLast { nav.isBeside(it.route) } else -1
    // Only the screen in front is a companion: a screen pushed from it covers both, as any push does.
    val besideSplit = companion >= 0 && companion == nav.entries.lastIndex && (companion == 0 || !nav.entries[companion - 1].sheet)
    // A sheet and a lower card are the same saved entry. Keep both screens at their
    // original composition sites as a window or a Deck column changes size.
    val detail = if (besideSplit) companion else if (roomy) nav.entries.indexOfLast { nav.isRelated(it.route) } else -1
    val split = detail >= 0 && (detail == 0 || !nav.entries[detail - 1].sheet)
    val above = if (split) {
      val entry = nav.entries[detail]
      Modifier.relatedOpener(if (besideSplit) sideWidth else null) { entry.out.value }
    } else Modifier
    // The layer that hides everything under it: the top pushed screen at rest (a companion beside its opener hides nothing).
    val splitKey = if (besideSplit) nav.entries[companion].key else null
    val cover by remember(nav, splitKey) {
      derivedStateOf { nav.entries.indexOfLast { !it.sheet && !it.leaving && it.out.value == 0f && it.key != splitKey } }
    }
    if (split) {
      val base = if (Colors.page == Colors.background) surfaceFillOn(Colors.page) else Colors.background
      Box(Modifier.fillMaxSize().background(base))
    }
    // The base: the root, or the tab bar's pages.
    // Keyed by the base: a TV's rail destination that becomes the base takes the focus as a screen brought in front does.
    val parentInFront = LocalBackInFront.current
    // Keep only the page directly below an interactive push. The root's index is -1.
    // Sheets and split views already show their opener. Older pages stay unplaced.
    val preview = if (depthMotion && !split && !nav.tv && !nav.reducedMotion && nav.entries.lastOrNull()?.pushedOverPage == true) {
      nav.entries.lastIndex - 1
    } else null
    Layer(
      shown = { cover < 0 },
      inFront = parentInFront && nav.top() == null,
      key = nav.base,
      frame = if (detail == 0) above else Modifier,
      preview = preview == -1,
    ) {
      // The window's glass of the base (its top toolbar, the bar) is out of sight once a screen is
      // pushed over it, and back once none is.
      val baseVisible = remember(nav, detail) { { nav.entries.isEmpty() || detail == 0 && nav.entries.size == 1 } }
      CompositionLocalProvider(
        // A nested stack's root is not its parent's pushed screen. Back
        // inside that root (e.g. closing a row) must not drag the parent.
        LocalScreenBack provides null,
        LocalRouteInFront provides (nav.entries.isEmpty()),
        LocalBackInFront provides (parentInFront && nav.top() == null),
        LocalLayerVisible provides baseVisible,
        LocalSharedLayer provides baseLayer,
      ) {
        if (tabs.isEmpty()) {
          // The root's page ends where the toolbar starts (its live inset; nothing while it draws nothing).
          val base = LocalChromeInsets.current
          val request = if (ownsToolbar) toolbar.request(ROOT_TOOLBAR) else LocalScreenToolbarRequest.current
          val rootInsets = if (!ownsToolbar) base else remember(base, density) {
            base.copy(reserve = { (base.reserve?.invoke() ?: 0) + toolbar.inset.px(density) })
          }
          // The root's lists answer `\.scrollTo` ([TabScrollTargets], `top` false: a stack with no tabs has no page `\.scrollToTop` takes up),
          // unless the stack is drawn in a page that already has targets.
          val rootRows = LocalTabScroll.current ?: remember { TabScrollTargets(top = false) }
          CompositionLocalProvider(LocalChromeInsets provides rootInsets, LocalScreenToolbarRequest provides request, LocalTabScroll provides rootRows) {
            holder.SaveableStateProvider("root") { Screen { draw(nav.shown(nav.base)) } }
          }
        } else {
          TabPages(nav, tabs, saved, draw, leading, leadingOpen, toolbar, tabsChrome)
        }
      }
    }
    for ((index, entry) in nav.entries.withIndex()) {
      key(entry.key) {
        val opener = split && index == detail - 1
        Layer(
          shown = { cover <= index },
          inFront = parentInFront && nav.top() === entry,
          frame = if (opener) above else Modifier,
          preview = preview == index && !entry.sheet,
        ) {
          val visible = remember(entry, opener) { { nav.entries.lastOrNull() === entry || nav.entries.indexOf(entry) == nav.entries.size - 2 && (opener || nav.entries.last().leaving) } }
          val back = remember(nav, entry) { ScreenBack(nav, entry) }
          val sharedLayer = remember(entry) { SharedLayer(entry.key, { entry.out.value }, entry.sheet) }
          // A pushed screen tells its mode to its own request; a sheet of the stack speaks for none (the toolbar gives way under it).
          val request = when {
            entry.sheet -> null
            ownsToolbar -> toolbar.request(entry.key)
            else -> LocalScreenToolbarRequest.current
          }
          if (ownsToolbar) DisposableEffect(entry.key) { onDispose { toolbar.forget(entry.key) } }
          // A pushed screen's (or a sheet's) lists answer `\.scrollTo` ([TabScrollTargets], `top` false), unless the stack is drawn in a page
          // that already has targets.
          val rows = LocalTabScroll.current ?: remember(entry) { TabScrollTargets(top = false) }
          CompositionLocalProvider(
            LocalTabScroll provides rows,
            LocalRouteInFront provides (index == nav.entries.lastIndex),
            LocalBackInFront provides (parentInFront && nav.top() === entry),
            LocalScreenBack provides back,
            LocalLayerVisible provides visible,
            LocalSharedLayer provides sharedLayer,
            LocalScreenToolbarRequest provides request,
          ) {
            holder.SaveableStateProvider(entry.key) {
              if (besideSplit && index == detail) {
                SheetPanel(true, { entry.out.value }, sideWidth) { draw(entry.route) }
              } else if (entry.sheet) SheetLayer(nav, entry, draw, split && index == detail) else PushedLayer(entry, draw, shared, pageFold, depthMotion)
            }
          }
        }
      }
    }
    // The shared views moving between two screens, above both.
    SharedElementOverlay(shared, Modifier.fillMaxSize())
    // The one toolbar, over every layer of the stack and composed after them all, so the mode a screen tells as it composes is read in the
    // same frame. A stack with no tabs leaves it to a bar the app draws itself (`BottomBar`).
    if (ownsToolbar && (tabs.isNotEmpty() || toolbar.appBars == 0)) {
      StackToolbar(nav, tabs, action, tabBarStyle, toolbar, tabsChrome, Modifier.align(Alignment.BottomCenter), if (nav.top() != null) pageFold else tabsChrome.fold)
    }
  }
  }
}

/**
 * `TabContent(of: route) { tab in … }`: the tab in front of a tabs screen (`@tab`). The stack keeps the screen while it moves between its tabs (the
 * entry's route, or the foot's tab, changes in place), so this is composed again with the route in front, and draws [content] for it. Each tab drawn
 * stays composed, as a tab navigator keeps its tabs: another tab chosen takes it out of the layout (neither measured nor drawn, out of focus for
 * `.onScreenFocus`), and choosing it again (its strip, Back) shows it as it was left: its state, what it read, its lists' scroll, nothing run again.
 * The tab that comes fades in (Material's fade through, 300ms on the emphasized curve) over the one it replaces, which stays drawn under it until it
 * is covered: a view both tabs draw alike (a profile's summary and strip at the head of each tab's list) does not move or dim.
 */
@Composable @androidx.compose.ui.UiComposable
fun <T : Any> TabContent(of: T, content: @Composable (T) -> Unit) {
  val screen = tabScreenOf(of)
  val front = tabKey(of)
  // The tabs drawn so far, in the order they were first shown: each keeps its place in the composition (its key).
  val visited = remember(screen) { mutableStateListOf<T>() }
  val at = visited.indexOfFirst { tabKey(it) == front }
  if (at < 0) visited.add(of) else if (visited[at] != of) visited[at] = of
  // The tab before the one in front, drawn under it while it fades in; the fade of the one in front.
  val last = remember(screen) { mutableStateOf(front) }
  val under = remember(screen) { mutableStateOf<Any?>(null) }
  if (last.value != front) {
    under.value = last.value
    last.value = front
  }
  // The outgoing tab's alpha can already be one. Start the new layer at its
  // own first-frame value before layout, including when a second tap interrupts.
  val instant = Environment.accessibilityReduceMotion
  val fade = remember(screen, front, instant) { Animatable(if (instant || under.value == null) 1f else 0f) }
  LaunchedEffect(fade) {
    if (under.value == null) return@LaunchedEffect
    if (!instant) {
      fade.animateTo(1f, androidx.compose.animation.core.tween(300, easing = androidx.compose.animation.core.CubicBezierEasing(0.2f, 0f, 0f, 1f)))
    }
    under.value = null
  }
  val inFront = LocalBackInFront.current
  val routeInFront = LocalRouteInFront.current
  val layerVisible = LocalLayerVisible.current
  // Shown in its screen (the screen's top chrome stack, [LocalStackShown]): a tab kept behind the one in front is never, so its list never
  // speaks for the screen and its pinned strip never docks the toolbar, whichever tab was composed first.
  val inScreen = LocalStackShown.current
  val frontNow = androidx.compose.runtime.rememberUpdatedState(front)
  Box {
    for (tab in visited) {
      val key = tabKey(tab)
      key(key) {
        val shown = key == front
        val placed = shown || (!instant && key == under.value)
        val visible = remember(layerVisible) { { layerVisible() && key == frontNow.value } }
        val shownInScreen = remember(inScreen) { { inScreen() && key == frontNow.value } }
        Box(
          Modifier
            .layout { measurable, constraints ->
              // A tab out of sight takes no room and is not placed: it is kept, not drawn. The one fading out stays under the one coming.
              if (!placed) layout(0, 0) {}
              else {
                val placeable = measurable.measure(constraints)
                layout(if (shown) placeable.width else 0, if (shown) placeable.height else 0) { placeable.place(0, 0) }
              }
            }
            .graphicsLayer { alpha = if (shown) fade.value else 1f }
            .zIndex(if (shown) 1f else 0f),
        ) {
          CompositionLocalProvider(
            LocalBackInFront provides (inFront && shown),
            LocalRouteInFront provides (routeInFront && shown),
            LocalLayerVisible provides visible,
            LocalStackShown provides shownInScreen,
          ) {
            if (tabScreenOf(tab) == screen) content(tab)
          }
        }
      }
    }
  }
}

/** What makes a tab another: its case and its values. */
private fun tabKey(route: Any): Any = (route as? Routable)?.routeSegments ?: route

/**
 * The screen of a stack a view is drawn in, for its `.onBack`: the gesture moves this screen as the
 * stack's own does ([follow]), and the screen's action decides what happens when it is let go.
 */
internal class ScreenBack(private val nav: Navigator, private val entry: RouteEntry) {
  suspend fun follow(progress: kotlinx.coroutines.flow.Flow<androidx.activity.BackEventCompat>, action: () -> Unit) {
    try {
      // Scaling describes the preview. Reserve the fade for a confirmed
      // dismissal so the foreground remains readable at every drag distance.
      val limit = if (nav.depthMotion && !entry.sheet) PREVIEW else 0.9f
      progress.collect { event ->
        if (!entry.leaving && !nav.reducedMotion) {
          entry.out.snapTo(event.progress.coerceIn(0f, 1f) * limit)
        }
      }
    } catch (e: CancellationException) {
      if (!entry.leaving) restore()
      throw e
    }
    if (entry.leaving) return
    action()
    // The action may have taken the screen away: it leaves from where the finger let go. If it did
    // not, the screen comes back.
    if (!entry.leaving) restore()
  }

  private suspend fun restore() {
    val scope = nav.scope
    if (scope == null) entry.out.snapTo(0f)
    else scope.launch { if (!entry.leaving) entry.out.animateTo(0f, Navigator.EXIT) }
  }
}

/** The screen of a stack in scope, null at the base (the root or a tab's page) and outside a stack. */
internal val LocalScreenBack = staticCompositionLocalOf<ScreenBack?> { null }

/** A fully covered preview has no hit region. Its coordinates stay in place, which
 * also keeps glass backdrops aligned when a drag changes direction. */
private object CoveredPage : Shape {
  private val empty = Outline.Rectangle(Rect.Zero)
  override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline = empty
}

/** All routes keep their composition. An interactive predecessor retains its render
 * layer, so the first gesture frame only changes visibility, without rebuilding
 * the covered list. Do not expose the preview as a second accessibility tree. */
@Composable @androidx.compose.ui.UiComposable
private fun Layer(
  shown: () -> Boolean,
  inFront: Boolean,
  key: Any? = null,
  frame: Modifier = Modifier,
  preview: Boolean = false,
  content: @Composable () -> Unit,
) {
  val focus = remember { ScreenFocusState() }
  val semantics = if (preview && !inFront) Modifier.clearAndSetSemantics {} else Modifier
  Box(
    // Each screen is a focus section: Back gives the D-pad's focus back to the view that pushed the screen over it (`Focus.kt`).
    Modifier.screenFocus(inFront, focus, key).then(frame).then(semantics).layout { measurable, constraints ->
      if (!preview && !shown()) {
        layout(constraints.fillWidth(), constraints.fillHeight()) {}
      } else {
        val placeable = measurable.measure(constraints)
        layout(placeable.width, placeable.height) {
          if (!preview) placeable.place(0, 0)
          else placeable.placeWithLayer(0, 0) {
            val covered = !shown()
            alpha = if (covered) 0f else 1f
            clip = covered
            shape = if (covered) CoveredPage else RectangleShape
          }
        }
      }
    },
  ) { CompositionLocalProvider(LocalScreenFocus provides focus) { content() } }
}

/**
 * Whether the screen in a stack's `Screen` is a surface of its own (`.ownScreen()`, set by its
 * [ScreenChrome]): the `Screen` then keeps no room for the status bar, and the surface runs under it.
 */
internal val LocalOwnScreen = staticCompositionLocalOf<androidx.compose.runtime.MutableState<Boolean>?> { null }

/**
 * Whether the screen in scope draws its content under the status bar, because its top toolbar floats over it:
 * the stack's [Screen] then leaves the status bar's inset to [ScreenChrome], which keeps the first row clear of it.
 */
internal class ScreenEdge {
  // A page and its replacement can coexist throughout an interactive pop.
  // Removing one claim must leave all the others intact.
  private val owners = androidx.compose.runtime.mutableIntStateOf(0)
  val claimed: Boolean get() = owners.intValue > 0
  fun enter() { owners.intValue++ }
  fun leave() { owners.intValue-- }
}

internal val LocalScreenEdge = staticCompositionLocalOf<ScreenEdge?> { null }

@Composable @androidx.compose.ui.UiComposable
internal fun ClaimScreenEdge(edge: ScreenEdge?, enabled: Boolean) {
  DisposableEffect(edge, enabled) {
    if (enabled) edge?.enter()
    onDispose { if (enabled) edge?.leave() }
  }
}

/**
 * A screen's room: the status bar's inset kept clear, as SwiftUI's safe area is, unless the screen
 * is a surface of its own (a reel's player, a story viewer), which runs edge to edge.
 */
@Composable @androidx.compose.ui.UiComposable
private fun Screen(content: @Composable () -> Unit) {
  val own = remember { mutableStateOf(false) }
  val edge = remember { ScreenEdge() }
  // An edge-to-edge page in a nested panel owns the same physical status
  // inset as the surrounding screen. Pass its claim up to the window.
  ClaimScreenEdge(LocalScreenEdge.current, own.value || edge.claimed)
  val top = WindowInsets.statusBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)
  val sides = WindowInsets.statusBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Horizontal)
  // The screen's underlay (`.underlay(…)`) is drawn across the whole window, under the system bars' room its content leaves clear.
  val underlay = remember { mutableStateOf<(@Composable () -> Unit)?>(null) }
  Box(Modifier.fillMaxSize()) {
    underlay.value?.let { layer -> ScreenUnderlay(layer) }
    Box(Modifier.fillMaxSize().then(if (own.value) Modifier else Modifier.windowInsetsPadding(if (edge.claimed) sides else top))) {
      // A child panel may have a separate stack. Its toolbar must count only
      // the status inset which this parent has not already applied to the box.
      val consumed = LocalAppConsumedInsets.current
      val applied = if (own.value || edge.claimed) consumed else consumed.union(top)
      CompositionLocalProvider(
        LocalOwnScreen provides own, LocalScreenEdge provides edge,
        LocalScreenUnderlay provides underlay, LocalAppConsumedInsets provides applied,
      ) { content() }
    }
  }
}

private const val PREVIEW = 0.56f

/** One reversible path for push, interactive Back, cancellation and release.
 * The layer is opaque until the finger lets go. Only the last part fades.
 * No viewport-sized translation, screenshot or measure pass during the drag. */
private fun androidx.compose.ui.graphics.GraphicsLayerScope.depthOfPage(out: Float) {
  val p = out.coerceIn(0f, 1f)
  val progress = (p / PREVIEW).coerceAtMost(1f)
  val fade = ((p - PREVIEW) / (1f - PREVIEW)).coerceIn(0f, 1f)
  alpha = 1f - fade * fade * (3f - 2f * fade)
  translationX = 0f
  scaleX = 1f - p * 0.13f
  scaleY = scaleX
  clip = p > 0f
  shape = if (p > 0f) RoundedCornerShape(26.dp.toPx() * progress) else androidx.compose.ui.graphics.RectangleShape
}

/** A pushed screen. A TV or shared element uses its own crossfade. */
@Composable @androidx.compose.ui.UiComposable
private fun PushedLayer(entry: RouteEntry, draw: @Composable (Any) -> Unit, shared: SharedElements, fold: BarFold, depthMotion: Boolean) {
  // On a TV a pushed screen fades in over the one under it, which darkens as it does (the screen's own page colour comes over it).
  val tv = LocalTv.current
  Box(
    Modifier
      .fillMaxSize()
      .nestedScroll(fold)
      .layout { measurable, constraints ->
        val placeable = measurable.measure(constraints)
        layout(placeable.width, placeable.height) {
          placeable.placeRelativeWithLayer(0, 0) {
            if (tv || shared.zooms(entry.key)) {
              // Never fully transparent: the screen is still drawn, so its shared view is recorded for the overlay.
              alpha = (1f - entry.out.value).coerceIn(0.001f, 1f)
            } else if (depthMotion) {
              depthOfPage(entry.out.value)
            } else {
              translationX = entry.out.value * placeable.width
            }
          }
        }
      }
      .background(Colors.page),
  ) {
    // Edge to edge, as a tab's page is: the content runs under the system's navigation bar and a scroll keeps its
    // last row clear of it ([LocalChromeInsets]); a screen's own bottom toolbar clears the bar itself. Where the screen asks for the app's
    // toolbar (`.bottomToolbar(.reply(…))`), its foot is the toolbar's live inset, read where it is used.
    val base = LocalChromeInsets.current
    val bar = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val floored = if (bar > base.bottom) base.copy(bottom = bar) else base
    val toolbar = LocalBottomToolbarInset.current
    val density = androidx.compose.ui.platform.LocalDensity.current
    val insets = remember(floored, toolbar, density) {
      val floor = with(density) { floored.bottom.roundToPx() }
      floored.copy(reserve = { (floored.reserve?.invoke() ?: 0) + (pageFoot(toolbar, density) - floor).coerceAtLeast(0) })
    }
    CompositionLocalProvider(LocalPushedScreen provides true, LocalChromeInsets provides insets) {
      Screen { draw(entry.route) }
    }
  }
}

/** Whether the screen in scope was pushed over the stack's root (its top toolbar sits lower, [ChromeMetrics.pushedLift]). */
internal val LocalPushedScreen = staticCompositionLocalOf { false }

/** Only related surfaces need the actual room in their cell. A Deck column in a
 * wide window can have room for a vertical split but not a second column. */
@Composable @androidx.compose.ui.UiComposable
private fun StackFrame(modifier: Modifier, adaptive: Boolean, content: @Composable BoxScope.(Boolean, Dp) -> Unit) {
  if (!adaptive) {
    Box(modifier.background(Colors.page)) { content(false, 0.dp) }
    return
  }
  val window = androidx.compose.ui.platform.LocalWindowInfo.current.containerSize
  val wide = with(androidx.compose.ui.platform.LocalDensity.current) { window.width.toDp() >= 1024.dp }
  BoxWithConstraints(modifier.background(Colors.page)) {
    content(wide && !LocalTv.current && constraints.hasBoundedHeight && maxHeight >= 512.dp,
      if (constraints.hasBoundedWidth) maxWidth else 0.dp)
  }
}

/** The first screen gives up exactly the room the second card enters, also during
 * predictive Back. Animate through measurement so scroll viewports track their edges. */
@Composable @androidx.compose.ui.UiComposable
private fun Modifier.relatedOpener(sideWidth: Dp? = null, out: () -> Float): Modifier {
  val gap = LocalDeckGap.current
  val radius = LocalDeckRadius.current
  return layout { measurable, constraints ->
    val shown = (1f - out()).coerceIn(0f, 1f)
    val room = if (sideWidth != null && constraints.hasBoundedWidth) {
      val width = (constraints.maxWidth - ((sideWidth.roundToPx() + gap.roundToPx()) * shown).toInt()).coerceAtLeast(0)
      constraints.copy(minWidth = width, maxWidth = width)
    } else if (sideWidth == null && constraints.hasBoundedHeight) {
      val full = constraints.fillHeight()
      val bottom = (full - gap.roundToPx().coerceIn(0, full)) / 2
      val height = full - ((full - bottom) * shown).toInt()
      constraints.copy(minHeight = height, maxHeight = height)
    } else constraints
    val part = measurable.measure(room)
    val width = if (sideWidth != null) constraints.fillWidth(part.width) else part.width
    layout(width, constraints.fillHeight(part.height)) { part.place(0, 0) }
  }.clip(if (sideWidth != null) RoundedCornerShape(radius) else RoundedCornerShape(bottomStart = radius, bottomEnd = radius))
    .background(Colors.page)
}

/** A sheet: risen from the bottom over Bloom's one backdrop, below the status bar; a tap on the backdrop closes it. */
@Composable @androidx.compose.ui.UiComposable
private fun SheetLayer(nav: Navigator, entry: RouteEntry, draw: @Composable (Any) -> Unit, split: Boolean) {
  Box(Modifier.fillMaxSize()) {
    if (!split) Box(
      Modifier
        .fillMaxSize()
        // Every overlay's backdrop (`bloomBackdrop`, the scrim), following the sheet's own way in and out.
        .bloomBackdrop { 1f - entry.out.value }
        .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {
          if (!entry.leaving) nav.leave(entry)
        },
    )
    SheetPanel(split, { entry.out.value }) { draw(entry.route) }
  }
}

/**
 * The trailing companion's width beside an opener in [width] (a `.sheet(beside:)` and a `beside:` route alike, docs/app-shell-panels.mdx):
 * 38% of the width between 320 and 440, while the opener keeps 480 and the gap; none when the two do not fit.
 */
internal fun besideSideWidth(width: Dp, gap: Dp): Dp? {
  val available = width - gap - 480.dp
  return if (available >= 320.dp) (width * 0.38f).coerceIn(320.dp, minOf(440.dp, available)) else null
}

/** Related sheets and routes share one size decision, gap, clipping and motion. The
 * opener stays composed at the same site across a resize and through dismissal. */
@Composable @androidx.compose.ui.UiComposable
internal fun RelatedSheetFrame(
  related: Boolean, beside: Boolean, open: Boolean, close: () -> Unit, onDismissed: (() -> Unit)?,
  opener: @Composable () -> Unit, detail: @Composable () -> Unit, modal: @Composable () -> Unit,
) {
  StackFrame(Modifier.fillMaxSize(), adaptive = true) { roomy, width ->
    val sideWidth = if (beside && roomy) besideSideWidth(width, LocalDeckGap.current) else null
    val split = if (beside) sideWidth != null else related && roomy
    val out = remember { Animatable(1f) }
    val dismissed by rememberUpdatedState(onDismissed)
    var mounted by remember { mutableStateOf(false) }
    LaunchedEffect(open, split) {
      if (!split) {
        mounted = false
        out.snapTo(1f)
      } else if (open) {
        mounted = true
        out.animateTo(0f, Navigator.ENTER)
      } else if (mounted) {
        out.animateTo(1f, Navigator.EXIT)
        mounted = false
        dismissed?.invoke()
      }
    }
    val showing = split && (open || mounted)
    if (showing) {
      val base = if (Colors.page == Colors.background) surfaceFillOn(Colors.page) else Colors.background
      Box(Modifier.fillMaxSize().background(base))
    }
    val above = if (showing) Modifier.relatedOpener(sideWidth) { out.value } else Modifier
    Box(above.fillMaxSize()) { opener() }
    if (showing) {
      androidx.activity.compose.BackHandler(enabled = open && LocalBackInFront.current) { close() }
      SheetPanel(true, { out.value }, sideWidth, detail)
    } else if (!split) modal()
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun SheetPanel(split: Boolean, out: () -> Float, sideWidth: Dp? = null, content: @Composable () -> Unit) {
  val gap = LocalDeckGap.current
  val corner = if (split) LocalDeckRadius.current else 16.dp
  Box(Modifier.fillMaxSize()) {
    Box(
      Modifier
        .fillMaxSize()
        .then(if (split) Modifier else Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(top = 12.dp))
        .layout { measurable, constraints ->
          if (sideWidth != null && constraints.hasBoundedWidth) {
            val available = constraints.fillWidth()
            val width = sideWidth.roundToPx().coerceIn(0, available)
            val part = measurable.measure(constraints.copy(minWidth = width, maxWidth = width))
            return@layout layout(available, part.height) {
              part.placeWithLayer(available - width, 0) { translationX = out() * width }
            }
          }
          val divide = split && constraints.hasBoundedHeight
          val full = constraints.fillHeight()
          val separation = gap.roundToPx().coerceIn(0, full)
          val start = if (divide) (full - separation) / 2 + separation else 0
          val room = if (divide) constraints.copy(minHeight = full - start, maxHeight = full - start) else constraints
          val placeable = measurable.measure(room)
          layout(placeable.width, start + placeable.height) {
            placeable.placeWithLayer(0, start) { translationY = out() * placeable.height }
          }
        }
        .clip(if (sideWidth != null) RoundedCornerShape(corner) else RoundedCornerShape(topStart = corner, topEnd = corner))
        .background(Colors.page)
        .windowInsetsPadding(WindowInsets.navigationBars),
    ) { content() }
  }
}

/**
 * The tab bar's pages (each visited one kept composed), edge to edge, under the stack's one toolbar ([StackToolbar]): a page's scroll runs
 * under it, its last row resting clear of its live inset ([LocalChromeInsets], [pageFoot]). Each page tells its mode to its own request.
 */
@Composable @androidx.compose.ui.UiComposable
private fun <T : Any> TabPages(
  nav: Navigator,
  tabs: List<Tab<T>>,
  saved: @Composable (Any, @Composable () -> Unit) -> Unit,
  draw: @Composable (Any) -> Unit,
  leading: (@Composable () -> Unit)? = null,
  leadingOpen: so.oxy.bloom.std.Binding<Boolean>? = null,
  toolbar: BottomToolbarHost,
  chrome: TabsChrome,
) {
  val scrolls = chrome.scrolls
  val base = LocalChromeInsets.current
  val density = androidx.compose.ui.platform.LocalDensity.current
  // The bar folds as the page in front scrolls (the toolbar contract §3); a tab chosen opens it.
  val fold = chrome.fold
  LaunchedEffect(nav.selected) { fold.open() }
  // The tabs are pages a horizontal swipe moves between, the content following the finger (a tab with an action of its own, the signed-out
  // Profile's sign-in, is reached by its press only). Each page is composed the first time it is shown or comes beside the one in front, and is
  // kept with its state and scroll from then on; a nested horizontal scroller (a carousel, a strip of chips, a gallery) moves first within
  // its bounds, and a swipe the first page cannot take (towards the start) reaches the shell around it (the drawer's reveal), unless the
  // stack has a leading page (`leading:`), which that swipe uncovers.
  val paged = remember(tabs) { tabs.filter { it.action == null } }
  // With a leading page (`leading:`) it is the pager's first page, before the tabs' ([LeadingPages]).
  val lead = if (leading != null && paged.isNotEmpty()) 1 else 0
  val pageOf = { route: Any -> LeadingPages.pageOfTab(paged.indexOfFirst { it.route == route }, lead) }
  val pager = androidx.compose.foundation.pager.rememberPagerState(initialPage = pageOf(nav.selected).coerceAtLeast(0)) { paged.size + lead }
  val wantsLeading = leadingOpen?.get?.invoke() == true
  val pagerScope = rememberCoroutineScope()
  // The values the pager's long-lived effects read as they are now: the tabs a page is (Profile becomes one once the session says who
  // the reader is) and the leading page. Captured at their first run, a settle compared the pager with the tabs of the first frame, never
  // matched again, and the tab chosen stayed Home whatever page the finger left in front (the bar's plate on Home over Notifications).
  // How many drags the pager has started: a lift after one is no tap ([PagerTaps]).
  val pagerDrags = remember { intArrayOf(0) }
  val latestPaged = rememberUpdatedState(paged)
  val latestLead = rememberUpdatedState(lead)
  val latestLeadingOpen = rememberUpdatedState(leadingOpen)
  val tick = rememberUpdatedState(rememberSelectionTick())
  // A tab chosen by its press (or by the app: a route of another tab) slides there; a page the finger settles on is the tab chosen.
  LaunchedEffect(nav.selected) {
    val target = pageOf(nav.selected)
    if (target >= 0 && target != pager.currentPage && !pager.isScrollInProgress) {
      if (wantsLeading) leadingOpen?.set?.invoke(false)
      pager.animateScrollToPage(target)
    }
  }
  // The pages changed under the pager (a tab became a page, the leading page came): it moves to the tab chosen at once, so the page in
  // front is still the tab the bar says.
  LaunchedEffect(paged.map { it.route }, lead) {
    val target = pageOf(nav.selected)
    if (target >= 0 && target != pager.currentPage && !pager.isScrollInProgress && !(lead > 0 && wantsLeading)) pager.scrollToPage(target)
  }
  // The app opens or closes the leading page (`leadingOpen` set): the pager slides there, or back to the tab chosen.
  LaunchedEffect(wantsLeading, lead) {
    if (lead == 0 || pager.isScrollInProgress) return@LaunchedEffect
    val target = if (wantsLeading) 0 else pageOf(nav.selected).coerceAtLeast(lead)
    if (pager.currentPage != target || pager.currentPageOffsetFraction != 0f) pager.animateScrollToPage(target)
  }
  LaunchedEffect(pager) {
    // Whether a finger moved the pages since they last came to rest (a settle it made is felt; one a press or the app made is not).
    var dragged = false
    launch {
      pager.interactionSource.interactions.collect {
        if (it is androidx.compose.foundation.interaction.DragInteraction.Start) {
          dragged = true
          pagerDrags[0]++
        }
      }
    }
    var before = pager.settledPage
    androidx.compose.runtime.snapshotFlow { pager.settledPage }.collect { page ->
      if (PagerSettle.ticks(before, page, dragged)) tick.value()
      dragged = false
      before = page
      val paged = latestPaged.value
      val lead = latestLead.value
      val leadingOpen = latestLeadingOpen.value
      // Settled on the leading page: it is open (never while it is only peeked at, so a camera there starts only now).
      val open = LeadingPages.isOpen(page, lead)
      if (lead > 0 && leadingOpen?.get?.invoke() != open) leadingOpen?.set?.invoke(open)
      val route = paged.getOrNull(LeadingPages.tabOfPage(page, lead))?.route ?: return@collect
      if (route != nav.selected && pager.pageCount == paged.size + lead) nav.push(route)
    }
  }
  // Resting on the leading page (read where it changes, not at each frame of a swipe): Back there returns to the first tab, and no bar is
  // drawn over it.
  val restingOnLead by remember(pager, lead) { derivedStateOf { lead > 0 && pager.settledPage == 0 && !pager.isScrollInProgress } }
  // What the stack's toolbar reads of the pages, written as they compose (the toolbar is composed after them).
  chrome.pager = pager
  chrome.lead = lead
  if (chrome.paged.size != paged.size || chrome.paged.indices.any { chrome.paged[it] != paged[it].route }) chrome.paged = paged.map { it.route!! }
  chrome.restingOnLead = restingOnLead
  // The leading page settled open: the tabs' pages are not in front under it.
  val leadOpen by remember(pager, lead) { derivedStateOf { LeadingPages.isOpen(pager.settledPage, lead) } }
  // Back on the leading page returns to the first tab (the page the stack's own Back would not know).
  androidx.activity.compose.BackHandler(enabled = nav.top() == null && restingOnLead) {
    leadingOpen?.set?.invoke(false)
    pagerScope.launch { pager.animateScrollToPage(pageOf(nav.selected).coerceAtLeast(lead)) }
  }
  DisposableEffect(lead) {
    if (lead > 0) LeadingPages.inUse++
    onDispose { if (lead > 0) LeadingPages.inUse-- }
  }
  // A swipe the leading page cannot take (towards the start, the pager at its first page) goes nowhere: it never reaches the shell's
  // drawer, which its menu button opens.
  val stopAtLead = remember(lead) {
    object : androidx.compose.ui.input.nestedscroll.NestedScrollConnection {
      override fun onPostScroll(consumed: androidx.compose.ui.geometry.Offset, available: androidx.compose.ui.geometry.Offset, source: androidx.compose.ui.input.nestedscroll.NestedScrollSource) =
        if (lead > 0) androidx.compose.ui.geometry.Offset(available.x, 0f) else androidx.compose.ui.geometry.Offset.Zero
      override suspend fun onPostFling(consumed: androidx.compose.ui.unit.Velocity, available: androidx.compose.ui.unit.Velocity) =
        if (lead > 0) androidx.compose.ui.unit.Velocity(available.x, 0f) else androidx.compose.ui.unit.Velocity.Zero
    }
  }
  // A horizontal swipe over a page is the page's own scroller's when that moved first (a carousel, a strip of chips): its leftover at its
  // end and its fling never page the tabs in the middle of it ([PageGestureOwner]); a swipe no scroller of the page can take pages them.
  val gestures = remember { PageGestureOwner() }
  val handoff = remember(gestures) {
    object : androidx.compose.ui.input.nestedscroll.NestedScrollConnection {
      override fun onPostScroll(consumed: androidx.compose.ui.geometry.Offset, available: androidx.compose.ui.geometry.Offset, source: androidx.compose.ui.input.nestedscroll.NestedScrollSource) =
        androidx.compose.ui.geometry.Offset(gestures.afterScroll(consumed.x, available.x), 0f)
      override suspend fun onPostFling(consumed: androidx.compose.ui.unit.Velocity, available: androidx.compose.ui.unit.Velocity) =
        androidx.compose.ui.unit.Velocity(gestures.afterFling(available.x), 0f)
    }
  }
  // Each finger down decides again (seen before any child, never consumed: a tap still reaches what it lands on). A lift after the pager
  // dragged is consumed before the pages see it ([PagerTaps]): a press under the finger never runs after a swipe moved the pages.
  val freshGesture = Modifier.pointerInput(gestures) {
    awaitEachGesture {
      val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
      gestures.down()
      val dragsAtDown = pagerDrags[0]
      while (true) {
        val change = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: break
        if (!change.pressed) {
          if (PagerTaps.swallowsLift(dragsAtDown, pagerDrags[0])) change.consume()
          break
        }
      }
    }
  }
  val composed = remember { mutableStateListOf<Any>() }
  // A screen pushed over the tabs (a post) takes the swipe: the tabs page only while one of them is in front.
  val paging = nav.top() == null
  Box(Modifier.fillMaxSize().nestedScroll(fold).nestedScroll(stopAtLead).then(freshGesture)) {
    androidx.compose.foundation.pager.HorizontalPager(
      state = pager,
      modifier = Modifier.fillMaxSize(),
      beyondViewportPageCount = (paged.size + lead - 1).coerceAtLeast(0),
      userScrollEnabled = paging && paged.size + lead > 1,
      // A key the saved state can hold (a Bundle's): the route's own text, not the route.
      key = { page -> if (page < lead) "leading" else "tab:${paged[page - lead].route}" },
    ) { page ->
      if (page < lead) {
        // The leading page, edge to edge on black: what it draws starts anything costly on `leadingOpen`, not while peeked at. Settled
        // open it is the page in front: its videos (a story's, a GIF's in a sheet over it) play, which a page not in front pauses.
        val outer = LocalLayerVisible.current
        val visible = remember(outer) { { outer() && LeadingPages.isOpen(pager.settledPage, lead) } }
        val leadingInFront = LocalRouteInFront.current && leadOpen
        Box(Modifier.fillMaxSize().background(Color.Black)) {
          CompositionLocalProvider(
            LocalRouteInFront provides leadingInFront,
            LocalChromeInsets provides base,
            LocalLayerVisible provides visible,
          ) { leading?.invoke() }
        }
        return@HorizontalPager
      }
      val route = paged[page - lead].route!!
      // Derived, so a page recomposes when it comes beside the one in front or leaves, never at each frame or page of a swipe.
      val near by remember(pager, page) {
        derivedStateOf { kotlin.math.abs(page - pager.currentPage) <= 1 && (pager.isScrollInProgress || page == pager.currentPage) }
      }
      val shown = route in composed || near || route == nav.selected
      if (shown && route !in composed) androidx.compose.runtime.SideEffect { if (route !in composed) composed.add(route) }
      if (shown) {
        // A page kept but out of sight (not the one in front, nor beside it while a finger moves the pages) keeps its composition and
        // state and is neither measured nor drawn: the pager would otherwise lay out and draw every kept page at each of its passes.
        // Derived too: the page is measured again when it wakes or sleeps, not at each frame the pages move.
        val awake by remember(pager, page) {
          derivedStateOf {
            kotlin.math.abs(page - (pager.currentPage + pager.currentPageOffsetFraction)) < 1.5f ||
              pager.isScrollInProgress && kotlin.math.abs(page - pager.targetPage) <= 1
          }
        }
        val asleep = Modifier.layout { measurable, constraints ->
          if (awake) {
            val placeable = measurable.measure(constraints)
            layout(placeable.width, placeable.height) { placeable.place(0, 0) }
          } else {
            layout(constraints.fillWidth(), constraints.fillHeight()) {}
          }
        }
        val outer = LocalLayerVisible.current
        // A tab is not in front while the leading page is open over it (its videos pause, as under a screen pushed over it).
        val inFront = route == nav.selected && !leadOpen
        val visible = remember(route, outer) { { outer() && nav.selected == route } }
        // The page tells its mode to its own request, and its foot is the toolbar's live inset (under `.docked` the resting room: it never folds).
        val request = toolbar.request(tabToolbar(route))
        val inset = toolbar.inset
        val insets = remember(base, inset, density) {
          base.copy(reserve = { (base.reserve?.invoke() ?: 0) + pageFoot(inset, density) })
        }
        CompositionLocalProvider(
          LocalRouteInFront provides (LocalRouteInFront.current && inFront),
          LocalChromeInsets provides insets,
          LocalLayerVisible provides visible,
          LocalScreenToolbarRequest provides request,
          LocalTabScroll provides scrolls.getOrPut(route) { TabScrollTargets() },
        ) {
          Box(asleep.fillMaxSize().nestedScroll(handoff)) { saved("tab:$route") { Screen { draw(nav.shown(route)) } } }
        }
      } else {
        Box(Modifier.fillMaxSize())
      }
    }
  }
}

/**
 * A tab's item: its glyph by name (its filled form when selected), or a person's picture in the glyph's place (`Tab(…).avatar(…)`:
 * Mention's Profile, the reader's own avatar); the name `"avatar"` alone is Bloom's avatar with no picture there (its person glyph).
 */
private fun barItem(title: String, icon: String, badge: TabBadge? = null, picture: DestinationAvatar? = null): BarItem {
  val avatar = picture ?: if (icon == "avatar") DestinationAvatar(null) else null
  if (avatar != null) {
    return BarItem(title, null, null, badge = badge, glyph = { DestinationAvatarGlyph(avatar) })
  }
  val (line, fill) = Icons.named(icon)
  return BarItem(title, line, fill, badge = badge)
}

/**
 * A bar the app draws itself (`BottomBar(…)`), the stack's one toolbar ([FloatingBottomBar]) where the app places it: the same island, the
 * same modes and the same companion slot. [action] (a FAB) is the companion beside the tabs, else [onSearch] (search, the one Button,
 * round, on the toolbar's glass in the neutral tone, as tall as the island, the DOM's `.bl-bottom-search-button`, named [searchLabel]);
 * [accessory] is a view on its own glass capsule above the island (a mini player, the DOM's `.bl-bottom-accessory`), in every mode but
 * `.hidden`. It reads the channel of the toolbar it stands for ([LocalBottomToolbarHost]): the mode of the screen in front, and the
 * full-screen presentations that hide it. A stack with no tabs that draws it draws no toolbar of its own.
 */
@Composable @androidx.compose.ui.UiComposable
fun BottomBar(
  tabs: List<Tab<String>>,
  selection: so.oxy.bloom.std.Binding<String>?,
  appearance: BottomBarStyle,
  modifier: Modifier = Modifier,
  action: (@Composable () -> Unit)? = null,
  onSearch: (() -> Unit)? = null,
  searchLabel: String = so.oxy.bloom.std.BloomWords.search,
  accessory: (@Composable () -> Unit)? = null,
) {
  val items = remember(tabs) { tabs.map { barItem(it.title, it.icon, it.marker, it.picture) } }
  val host = LocalBottomToolbarHost.current
  DisposableEffect(host) {
    host.appBars++
    onDispose { host.appBars-- }
  }
  val panel = LocalPanelBarFold.current
  val insetByToolbar = panel != null && LocalFloatingBottomToolbarInput.current
  val selected = tabs.indexOfFirst { it.route == selection?.value }
  LaunchedEffect(panel, selected) { panel?.open() }
  // A composed bar owns its own button metrics. Do not let an enclosing
  // panel's inline toolbar force a 44 dp height on the taller tab companion.
  CompositionLocalProvider(
    LocalTopToolbarControls provides false,
    LocalFloatingBottomToolbarInput provides false,
    LocalBloomButtonStyle provides ButtonStyle.solid,
  ) {
    FloatingBottomBar(
      items = items,
      selected = selected,
      folded = panel?.folded == true,
      onSelect = { selection?.set(tabs[it].route) },
      action = action,
      modifier = modifier,
      appearance = appearance,
      mode = host.mode(embedded = panel != null),
      onSearch = onSearch,
      searchLabel = searchLabel,
      accessory = accessory,
      // A bar inside a panel already has the panel's safe inset. A bar
      // drawn directly at the window edge owns the navigation gesture gap.
      windowFoot = panel == null,
      insetByToolbar = insetByToolbar,
      onCloseSearch = host::closeSearch,
    )
  }
}

/**
 * Where a route's page ends under the app's toolbar, in px (the toolbar contract §8 and §10): the toolbar's live inset, so the page follows
 * its fold and its morph in the same frame. Under `.docked` the tabs never fold while the screen is in front, so it is their resting room
 * and the page (a reel) never changes size. Read where the room is used.
 */
internal fun pageFoot(inset: BottomToolbarInset, density: androidx.compose.ui.unit.Density): Int = inset.px(density)

/** The key of the root's request (a stack with no tabs), and of a tab's page. */
internal const val ROOT_TOOLBAR = "root"

internal fun tabToolbar(route: Any): String = "tab:$route"

/**
 * What the stack's toolbar reads of its tab pages ([TabPages] writes it as it composes): the fold, what each page scrolls, the pager and the
 * leading page.
 */
@Stable
internal class TabsChrome(density: Float) {
  /** The bar folds as the page in front scrolls (the toolbar contract §3); a tab chosen opens it. */
  val fold = BarFold(density)

  /** What each page scrolls, by route: a tab pressed again goes back to its top first (`TabScrollTargets`). */
  val scrolls = mutableMapOf<Any, TabScrollTargets>()
  var pager by mutableStateOf<androidx.compose.foundation.pager.PagerState?>(null)
  var lead by mutableStateOf(0)
  var paged by mutableStateOf<List<Any>>(emptyList())

  /** Resting on the leading page: the toolbar is not drawn over it. */
  var restingOnLead by mutableStateOf(false)
}

/**
 * The stack's one toolbar ([FloatingBottomBar]): the tabs, the app's action, and the mode the route in front asks for ([BottomToolbarHost]),
 * hidden while the stack rests on its leading page and fading with the first tab as that is uncovered.
 */
@Composable @androidx.compose.ui.UiComposable
private fun <T : Any> StackToolbar(
  nav: Navigator,
  tabs: List<Tab<T>>,
  action: (@Composable () -> Unit)?,
  tabBarStyle: BottomBarStyle,
  host: BottomToolbarHost,
  chrome: TabsChrome,
  modifier: Modifier,
  fold: BarFold,
) {
  val reselectScope = rememberCoroutineScope()
  val items = remember(tabs) { tabs.map { tab -> barItem(tab.title, tab.icon, tab.marker, tab.picture) } }
  val pager = chrome.pager
  val lead = chrome.lead
  val live = remember(host, chrome) { { if (chrome.restingOnLead) BottomToolbarMode__hidden else host.mode() } }
  // The room the toolbar rests at for the mode in front, read by the screens laid out before the toolbar is composed (its first frame).
  val tabsRest = barFootprint(tabBarStyle)
  val navigation = WindowInsets.navigationBars
  val empty = tabs.isEmpty() && action == null
  SideEffect {
    host.inset.resting = {
      restingToolbarInset(live().kind, tabsRest.roundToPx(), navigation.getBottom(this), BottomToolbarMetrics.PILL.dp.roundToPx(), BottomToolbarMetrics.PILL_LIFT.dp.roundToPx(), empty, if (tabs.isEmpty()) 0 else ChromeMetrics.accessoryGap.roundToPx())
    }
  }
  FloatingBottomBar(
    items = items,
    selected = tabs.indexOfFirst { it.route == nav.selected },
    onSelect = { index ->
      val tab = tabs[index]
      val action = tab.action
      val reselect = tab.reselect
      // The tab in front pressed again at its root: a page scrolled down goes back to its top, and at the top it is the screen's
      // reselect (`Tab.onReselect`), never a push that changes nothing.
      val again = tab.route == nav.selected && nav.top() == null
      val page = chrome.scrolls[tab.route]
      when {
        action != null -> action()
        again && page != null && !page.atTop() -> reselectScope.launch { page.toTop() }
        again && reselect != null -> reselect()
        else -> nav.push(tab.route)
      }
    },
    action = action,
    appearance = tabBarStyle,
    modifier = modifier.then(
      if (lead == 0 || pager == null) Modifier
      else Modifier.graphicsLayer { alpha = LeadingPages.firstTabShown(pager.currentPage + pager.currentPageOffsetFraction, lead) },
    ),
    folded = fold.folded,
    // While the pages move under a finger, the plate follows them (the bar's index of the page, and how far the next has come).
    tracking = {
      val moving = chrome.pager
      if (moving == null || !moving.isScrollInProgress) null
      else BarPlate.at(moving.currentPage + moving.currentPageOffsetFraction, chrome.lead, chrome.paged.size) { i -> tabs.indexOfFirst { it.route == chrome.paged[i] } }
    },
    mode = live(),
    inset = host.inset,
    liveMode = live,
    onCloseSearch = host::closeSearch,
  )
}

/**
 * A stack's leading page (`NavigationStack(leading:)`, a camera before Home): the pager's pages are it, when there is one (`lead` 1),
 * then the tabs' pages in order.
 */
internal object LeadingPages {
  /** How many stacks drawn now have a leading page: the reveal drawer's edge drag yields to them ([AiChatShell]). */
  var inUse by androidx.compose.runtime.mutableIntStateOf(0)

  /** The pager's page of the tab at `tab` (-1 for none). */
  fun pageOfTab(tab: Int, lead: Int): Int = if (tab < 0) -1 else tab + lead

  /** The tab at the pager's `page`; -1 is the leading page. */
  fun tabOfPage(page: Int, lead: Int): Int = page - lead

  /** Whether the leading page is open: there is one and the pager rests on it (a peek, the pager still moving, is not). */
  fun isOpen(settledPage: Int, lead: Int): Boolean = lead > 0 && settledPage == 0

  /** How much of the first tab is in sight at the pager's `position` (its page plus the offset): the tab bar's opacity, 1 without a leading page. */
  fun firstTabShown(position: Float, lead: Int): Float = if (lead == 0) 1f else position.coerceIn(0f, 1f)
}
