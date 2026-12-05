// BloomUI's navigation on Compose (stdlib/Bloom/Navigation.bloom; ADR 0004's native host): the
// app's `NavigationStack(root:tabs:sheets:) { route in … }` as a stack of routes the runtime owns,
// with no React Native and no Navigation library in between.
//
// - `push(route)` slides the route's screen in over the one in front (a `sheets:` route rises as a
//   sheet instead); `dismiss()` and the platform's Back (predictive on Android 14+) take it away;
//   `replace(route)` swaps the screen in front.
// - With `tabs:`, the root is the tab bar's pages; a tab's route pushed selects it.
// - A screen under another stays composed, so its `@State`, its lists' scroll and its loaded data
//   are there when it is back in front (SwiftUI's `NavigationStack` keeps them too), but it is
//   neither measured nor drawn while a screen covers it.
//
// SwiftUI's side (the Mac lane) maps one to one: `NavigationStack(path:)` over the same routes,
// `.sheet(item:)` for `sheets:`, `TabView` for `tabs:`.
package so.oxy.bloom.ui

import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.fillMaxSize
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
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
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
}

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
}

/**
 * A tab of a `NavigationStack`: its route, title and icon name. `out T`: a tab of one case (`Route.Notifications`, a subtype of the sealed `Route` an enum
 * with associated values becomes) is a tab of the route type, so `Tab(route: Route.notifications, …).badge(.dot)` fits the stack's `[Tab<Route>]` beside the others.
 */
class Tab<out T>(val route: T, val title: String, val icon: String, val marker: TabBadge? = null) {
  /** `Tab(...).badge(.dot)`: the tab with a badge on it (`null` takes it off). */
  fun badge(badge: TabBadge?): Tab<T> = Tab(route, title, icon, badge)
}

/** A screen on the stack: its route, the key its saved state is held by, and how far it is out. */
@Stable
internal class RouteEntry(val route: Any, val key: Long, val sheet: Boolean, shown: Boolean) {
  /** 0: in front, at rest. 1: out (to the right for a pushed screen, below for a sheet). */
  val out = Animatable(if (shown) 0f else 1f)

  /** Going away: no longer the screen Back or `dismiss()` takes. */
  var leaving by mutableStateOf(false)
}

/** The navigation a `NavigationStack` draws: the tab in front, and the screens pushed over it. */
@Stable
class Navigator internal constructor(
  internal val root: Any,
  internal val tabs: List<Tab<*>>,
  internal val sheetRoutes: List<Any>,
) {
  internal var selected by mutableStateOf<Any>(tabs.firstOrNull()?.route ?: root)
  internal val entries = mutableStateListOf<RouteEntry>()
  internal var scope: CoroutineScope? = null
  private var nextKey = 1L

  /** The screen Back takes away, if any. */
  internal fun top(): RouteEntry? = entries.lastOrNull { !it.leaving }

  /** Whether Back has somewhere to go in this stack: a screen pushed, or a tab other than the first. */
  val canGoBack: Boolean
    get() = top() != null || (tabs.isNotEmpty() && selected != tabs.first().route)

  /** A `sheets:` route: one of the listed values, or a case of one listed (`.compose(replyTo:)`). */
  private fun isSheet(route: Any): Boolean =
    sheetRoutes.any { it == route || (it !is Enum<*> && it.javaClass == route.javaClass) }

  fun push(route: Any) {
    if (tabs.any { it.route == route }) {
      selected = route
      popAll()
      return
    }
    if (tabs.isEmpty() && route == root) {
      popAll()
      return
    }
    val entry = RouteEntry(route, nextKey++, isSheet(route), shown = scope == null)
    entries.add(entry)
    scope?.launch { entry.out.animateTo(0f, ENTER) }
  }

  /**
   * Opens the route `segments` name (a deep link's path, `/post/42`): the root or a tab selected
   * with nothing over it, any other route pushed over the screen in front. False when no route
   * has that path.
   */
  fun open(segments: List<String>): Boolean {
    val first = tabs.firstOrNull()?.route ?: root
    if (segments.isEmpty()) {
      push(first)
      return true
    }
    val route = (root as? Routable)?.routeTable?.route(segments) ?: return false
    push(if (route == root) first else route)
    return true
  }

  fun replace(route: Any) {
    val top = top()
    if (top == null) {
      if (tabs.any { it.route == route }) selected = route
      return
    }
    val index = entries.indexOf(top)
    entries[index] = RouteEntry(route, nextKey++, isSheet(route), shown = true)
  }

  /** Back: the screen in front away, or the first tab. False when there is nowhere to go. */
  fun back(): Boolean {
    val top = top()
    if (top == null) {
      if (tabs.isNotEmpty() && selected != tabs.first().route) {
        selected = tabs.first().route!!
        return true
      }
      return false
    }
    leave(top)
    return true
  }

  internal fun leave(entry: RouteEntry) {
    entry.leaving = true
    val scope = scope
    if (scope == null) {
      entries.remove(entry)
      return
    }
    scope.launch {
      entry.out.animateTo(1f, EXIT)
      entries.remove(entry)
    }
  }

  private fun popAll() {
    for (entry in entries.toList()) if (!entry.leaving) leave(entry)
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

  /** The navigator `push`, `replace` and `dismiss` act on (the host's, for a deep link or a test). */
  val navigator: Navigator? get() = current

  /** A link that came before any `NavigationStack` was drawn: the first one drawn opens it. */
  @Volatile
  internal var pending: List<String>? = null

  /**
   * Opens a deep link (the activity's `ACTION_VIEW` data): `https://mention.org/post/42` or
   * `mention://post/42` opens the route whose path is `/post/42`. Before the app's stack is drawn
   * (a cold start), the stack opens it as it starts. False when the stack has no such route.
   */
  fun open(uri: android.net.Uri): Boolean {
    val segments = segments(uri)
    val nav = current
    if (nav == null) {
      pending = segments
      return true
    }
    return nav.open(segments)
  }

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

/** Goes to `route`: pushed, or presented when it is one of the stack's `sheets:`. */
fun push(route: Any) {
  Navigation.current?.push(route)
}

/** Goes to `route` in place of the screen in front. */
fun replace(route: Any) {
  Navigation.current?.replace(route)
}

/** Back to the screen under this one (or closes the sheet in front). */
fun dismiss() {
  Navigation.current?.back()
}

/** The address of `route` (`"/post/42"`). */
fun href(route: Any): String = Navigation.current?.href(route) ?: "/"

/**
 * `NavigationLink(route) { content }`: [content] that goes to [route] when it is pressed (`push(route)`: pushed, or presented when the route is one of
 * the stack's `sheets:`). It is a pressable with the look of a toolbar button's press (a small scale and dimming while it is held, drawn in the layer),
 * and one node to a screen reader, announced as a button. [route] is any route: a view that is generic over it knows no `Routable` of the app's.
 */
@Composable
fun NavigationLink(route: Any, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  Box(
    modifier
      .pressedLook { pressed }
      .clickable(interactionSource = source, indication = null, role = androidx.compose.ui.semantics.Role.Button) { push(route) },
  ) { content() }
}

/**
 * `NavigationStack(root:tabs:sheets:) { route in … }`: `root` (or, with `tabs:`, the tab in front
 * over a bottom bar), each route pushed over it drawn by `content`, Back and `dismiss()` taking
 * them away.
 */
@Composable
fun <T : Any> NavigationStack(
  root: T,
  tabs: List<Tab<T>> = emptyList(),
  sheets: List<T> = emptyList(),
  action: Tab<T>? = null,
  tabBarStyle: BottomBarStyle = BottomBarStyle.glass,
  modifier: Modifier = Modifier,
  content: @Composable (T) -> Unit,
) {
  val scope = rememberCoroutineScope()
  val nav = remember {
    Navigator(root, tabs, sheets).also { created ->
      // A cold start's deep link, opened before the first frame (no animation in).
      Navigation.pending?.let { link ->
        Navigation.pending = null
        created.open(link)
      }
    }
  }
  nav.scope = scope
  DisposableEffect(nav) {
    val outer = Navigation.current
    Navigation.current = nav
    onDispose { if (Navigation.current === nav) Navigation.current = outer }
  }
  // The platform's Back. A pushed screen or a sheet follows the predictive gesture; let go, it
  // leaves; cancelled, it slides back in.
  PredictiveBackHandler(enabled = nav.canGoBack) { progress ->
    val top = nav.top()
    if (top == null) {
      progress.collect {}
      nav.back()
      return@PredictiveBackHandler
    }
    try {
      progress.collect { event -> top.out.snapTo(event.progress * 0.9f) }
      nav.leave(top)
    } catch (e: CancellationException) {
      scope.launch { top.out.animateTo(0f, Navigator.ENTER) }
      throw e
    }
  }
  val holder = rememberSaveableStateHolder()
  @Suppress("UNCHECKED_CAST")
  val draw: @Composable (Any) -> Unit = { route -> content(route as T) }
  // The layer that hides everything under it: the top pushed screen at rest.
  val cover by remember(nav) {
    derivedStateOf { nav.entries.indexOfLast { !it.sheet && !it.leaving && it.out.value == 0f } }
  }
  Box(modifier.fillMaxSize().background(Colors.page)) {
    // The base: the root, or the tab bar's pages.
    Layer(shown = { cover < 0 }) {
      // The window's glass of the base (its top toolbar, the bar) is out of sight once a screen is
      // pushed over it, and back once none is.
      val baseVisible = remember(nav) { { nav.entries.isEmpty() } }
      CompositionLocalProvider(
        LocalRouteInFront provides (nav.entries.isEmpty()),
        LocalBackInFront provides (nav.top() == null),
        LocalLayerVisible provides baseVisible,
      ) {
        if (tabs.isEmpty()) {
          holder.SaveableStateProvider("root") { Screen { draw(root) } }
        } else {
          TabPages(nav, tabs, action, tabBarStyle, holder::SaveableStateProvider, draw)
        }
      }
    }
    for ((index, entry) in nav.entries.withIndex()) {
      key(entry.key) {
        Layer(shown = { cover <= index }) {
          val visible = remember(entry) { { nav.entries.lastOrNull() === entry || nav.entries.indexOf(entry) == nav.entries.size - 2 && nav.entries.last().leaving } }
          val back = remember(nav, entry) { ScreenBack(nav, entry) }
          CompositionLocalProvider(
            LocalRouteInFront provides (index == nav.entries.lastIndex),
            LocalBackInFront provides (nav.top() === entry),
            LocalScreenBack provides back,
            LocalLayerVisible provides visible,
          ) {
            holder.SaveableStateProvider(entry.key) {
              if (entry.sheet) SheetLayer(nav, entry, draw) else PushedLayer(entry, draw)
            }
          }
        }
      }
    }
  }
}

/**
 * The screen of a stack a view is drawn in, for its `.onBack`: the gesture moves this screen as the
 * stack's own does ([follow]), and the screen's action decides what happens when it is let go.
 */
internal class ScreenBack(private val nav: Navigator, private val entry: RouteEntry) {
  suspend fun follow(progress: kotlinx.coroutines.flow.Flow<androidx.activity.BackEventCompat>, action: () -> Unit) {
    try {
      progress.collect { event -> entry.out.snapTo(event.progress * 0.9f) }
    } catch (e: CancellationException) {
      nav.scope?.launch { entry.out.animateTo(0f, Navigator.ENTER) } ?: entry.out.snapTo(0f)
      throw e
    }
    action()
    // The action may have taken the screen away: it leaves from where the finger let go. If it did
    // not, the screen comes back.
    if (!entry.leaving) nav.scope?.launch { entry.out.animateTo(0f, Navigator.ENTER) } ?: entry.out.snapTo(0f)
  }
}

/** The screen of a stack in scope, null at the base (the root or a tab's page) and outside a stack. */
internal val LocalScreenBack = staticCompositionLocalOf<ScreenBack?> { null }

/** A layer of the stack: composed always, measured and drawn only while [shown]. */
@Composable
private fun Layer(shown: () -> Boolean, content: @Composable () -> Unit) {
  Box(
    Modifier.layout { measurable, constraints ->
      if (!shown()) {
        layout(constraints.maxWidth, constraints.maxHeight) {}
      } else {
        val placeable = measurable.measure(constraints)
        layout(placeable.width, placeable.height) { placeable.place(0, 0) }
      }
    },
  ) { content() }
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
internal val LocalScreenEdge = staticCompositionLocalOf<androidx.compose.runtime.MutableState<Boolean>?> { null }

/**
 * Whether a tab page's screen draws its own bar in place of the app's (`.replacesBottomBar()`, set
 * by its [ScreenChrome]): the page then keeps no room for the bar, and the bar is not drawn while
 * the page is in front.
 */
internal val LocalBarReplaced = staticCompositionLocalOf<androidx.compose.runtime.MutableState<Boolean>?> { null }

/**
 * A screen's room: the status bar's inset kept clear, as SwiftUI's safe area is, unless the screen
 * is a surface of its own (a reel's player, a story viewer), which runs edge to edge.
 */
@Composable
private fun Screen(content: @Composable () -> Unit) {
  val own = remember { mutableStateOf(false) }
  val edge = remember { mutableStateOf(false) }
  val top = WindowInsets.statusBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)
  val sides = WindowInsets.statusBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Horizontal)
  // The screen's underlay (`.underlay(…)`) is drawn across the whole window, under the system bars' room its content leaves clear.
  val underlay = remember { mutableStateOf<(@Composable () -> Unit)?>(null) }
  Box(Modifier.fillMaxSize()) {
    underlay.value?.let { layer -> ScreenUnderlay(layer) }
    Box(Modifier.fillMaxSize().then(if (own.value) Modifier else Modifier.windowInsetsPadding(if (edge.value) sides else top))) {
      CompositionLocalProvider(LocalOwnScreen provides own, LocalScreenEdge provides edge, LocalScreenUnderlay provides underlay) { content() }
    }
  }
}

/** A pushed screen: slid in from the end, opaque. */
@Composable
private fun PushedLayer(entry: RouteEntry, draw: @Composable (Any) -> Unit) {
  Box(
    Modifier
      .fillMaxSize()
      .layout { measurable, constraints ->
        val placeable = measurable.measure(constraints)
        layout(placeable.width, placeable.height) {
          placeable.placeRelativeWithLayer(0, 0) { translationX = entry.out.value * placeable.width }
        }
      }
      .background(Colors.page),
  ) {
    // Edge to edge, as a tab's page is: the content runs under the system's navigation bar and a scroll keeps its
    // last row clear of it ([LocalChromeInsets]); a screen's own bottom toolbar clears the bar itself.
    val base = LocalChromeInsets.current
    val bar = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val insets = if (bar > base.bottom) base.copy(bottom = bar) else base
    CompositionLocalProvider(LocalPushedScreen provides true, LocalChromeInsets provides insets) {
      Screen { draw(entry.route) }
    }
  }
}

/** Whether the screen in scope was pushed over the stack's root (its top toolbar sits lower, [ChromeMetrics.pushedLift]). */
internal val LocalPushedScreen = staticCompositionLocalOf { false }

/** A sheet: risen from the bottom over a scrim, below the status bar; a tap on the scrim closes it. */
@Composable
private fun SheetLayer(nav: Navigator, entry: RouteEntry, draw: @Composable (Any) -> Unit) {
  Box(Modifier.fillMaxSize()) {
    Box(
      Modifier
        .fillMaxSize()
        .layout { measurable, constraints ->
          val placeable = measurable.measure(constraints)
          layout(placeable.width, placeable.height) {
            placeable.placeWithLayer(0, 0) { alpha = 1f - entry.out.value }
          }
        }
        .background(Color.Black.copy(alpha = 0.4f))
        .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {
          if (!entry.leaving) nav.leave(entry)
        },
    )
    Box(
      Modifier
        .fillMaxSize()
        .windowInsetsPadding(WindowInsets.statusBars)
        .padding(top = 12.dp)
        .layout { measurable, constraints ->
          val placeable = measurable.measure(constraints)
          layout(placeable.width, placeable.height) {
            placeable.placeWithLayer(0, 0) { translationY = entry.out.value * placeable.height }
          }
        }
        .clip(RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp))
        .background(Colors.page)
        .windowInsetsPadding(WindowInsets.navigationBars),
    ) { draw(entry.route) }
  }
}

/**
 * The tab bar's pages (each visited one kept composed), edge to edge, under Bloom's floating
 * bottom bar ([FloatingBottomBar]) and its action: a page's scroll runs under the bar, its last row
 * resting clear of it ([LocalChromeInsets]).
 */
@Composable
private fun <T : Any> TabPages(
  nav: Navigator,
  tabs: List<Tab<T>>,
  action: Tab<T>?,
  tabBarStyle: BottomBarStyle,
  saved: @Composable (Any, @Composable () -> Unit) -> Unit,
  draw: @Composable (Any) -> Unit,
) {
  val visited = remember { mutableStateListOf<Any>() }
  if (nav.selected !in visited) visited.add(nav.selected)
  // Each page's `.replacesBottomBar()`, kept by route.
  val replaced = remember { mutableMapOf<Any, androidx.compose.runtime.MutableState<Boolean>>() }
  val base = LocalChromeInsets.current
  val insets = base.copy(bottom = base.bottom + barFootprint(tabBarStyle))
  Box(Modifier.fillMaxSize()) {
    for (route in visited) {
      key(route) {
        Layer(shown = { nav.selected == route }) {
          val outer = LocalLayerVisible.current
          val visible = remember(route, outer) { { outer() && nav.selected == route } }
          val own = replaced.getOrPut(route) { mutableStateOf(false) }
          CompositionLocalProvider(
            LocalRouteInFront provides (LocalRouteInFront.current && nav.selected == route),
            LocalChromeInsets provides (if (own.value) base else insets),
            LocalLayerVisible provides visible,
            LocalBarReplaced provides own,
          ) {
            saved("tab:$route") { Screen { draw(route) } }
          }
        }
      }
    }
    val items = remember(tabs) { tabs.map { tab -> barItem(tab.title, tab.icon, tab.marker) } }
    val bar = remember(action) {
      action?.let { a -> BarAction(a.title, Icons.named(a.icon).first) { nav.push(a.route) } }
    }
    if (replaced[nav.selected]?.value != true) {
      FloatingBottomBar(
        items = items,
        selected = tabs.indexOfFirst { it.route == nav.selected },
        onSelect = { index -> nav.push(tabs[index].route) },
        action = bar,
        appearance = tabBarStyle,
        modifier = Modifier.align(Alignment.BottomCenter),
      )
    }
  }
}

/**
 * A tab's item: its glyph by name (its filled form when selected), or `"avatar"`: the reader's
 * avatar in the glyph's place (Mention's Profile tab), Bloom's empty avatar until there is one.
 */
private fun barItem(title: String, icon: String, badge: TabBadge? = null): BarItem {
  if (icon == "avatar") {
    return BarItem(title, null, null, badge = badge, glyph = { selected ->
      Box(
        Modifier
          .fillMaxSize()
          .clip(androidx.compose.foundation.shape.CircleShape)
          .background(if (selected) Colors.primary else Colors.mutedFill),
      )
    })
  }
  val (line, fill) = Icons.named(icon)
  return BarItem(title, line, fill, badge = badge)
}

/** An embedded navigation bar sharing the capsule, gesture and tab descriptors of NavigationStack. */
@Composable
fun BottomBar(tabs: List<Tab<String>>, selection: so.oxy.bloom.std.Binding<String>?, appearance: BottomBarStyle, modifier: Modifier = Modifier, action: (@Composable () -> Unit)? = null) {
  val items = remember(tabs) { tabs.map { barItem(it.title, it.icon, it.marker) } }
  if (items.isEmpty() && action == null) return
  val selected = tabs.indexOfFirst { it.route == selection?.value }
  val bare = appearance == BottomBarStyle.bare
  val cellWidth = if (bare) ChromeMetrics.bareCellWidth else ChromeMetrics.maxItem
  val width = cellWidth * tabs.size + ChromeMetrics.rowPad * 2
  Row(
    modifier.fillMaxWidth().padding(bottom = if (bare) ChromeMetrics.bareBottomGap else 0.dp),
    horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(ChromeMetrics.actionGap, Alignment.CenterHorizontally),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (items.isNotEmpty()) {
      Box(Modifier.weight(1f, fill = false)) {
        TabCapsule(items, selected, { selection?.set(tabs[it].route) }, Modifier.widthIn(max = width).fillMaxWidth(), appearance)
      }
    }
    action?.invoke()
  }
}
