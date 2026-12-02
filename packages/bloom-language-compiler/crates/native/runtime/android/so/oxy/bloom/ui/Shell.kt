package so.oxy.bloom.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** `.drawer(…)`: how the sidebar arrives on a phone: over the page, or with the page moved aside. */
enum class ShellDrawer { overlay, reveal }

/** A `Sidebar`'s edge: a `card`, `plain` or `docked`. A phone's drawer is plain either way. */
enum class SidebarSurface { card, plain, docked }

/** A `Sidebar`'s size; a phone's drawer draws `md`'s rows. */
enum class SidebarSize { sm, md, lg }

/** `.contentAlignment(…)`: the drawer's rows pinned under its header (`start`) or centred. */
enum class ContentAlignment { start, center }

/**
 * `Destination(name, href)`: one of the app's places (Bloom's `AppDestination`): a tab of the
 * stack's bar (`bar`), a row of the drawer (shown when it has a label and an icon, unless
 * `sidebar = false`), or a page of neither (`page`). `href` is its address, opened through the
 * stack's routes; `onPress` replaces that.
 */
class Destination(
  val name: String,
  val href: String,
  val label: String? = null,
  val icon: IconData? = null,
  val activeIcon: IconData? = null,
  /** A view in the glyph's place (the reader's avatar), told whether its destination is selected. */
  val iconView: (@Composable (Boolean) -> Unit)? = null,
  val badge: Number? = null,
  val page: Boolean = false,
  val bar: Boolean = false,
  val sidebar: Boolean? = null,
  val sidebarAfter: String? = null,
  val onPress: (() -> Unit)? = null,
  val onLongPress: (() -> Unit)? = null,
) {
  internal val hasIcon: Boolean get() = icon != null || iconView != null

  /** A row of the drawer: asked for, or by default when it has a label and an icon. */
  internal val inSidebar: Boolean get() = sidebar ?: (!page && label != null && hasIcon)
}

/** `.primaryAction(icon, label, destination)`: the bar's FAB, going to `destination`'s place. */
class ShellAction(val icon: IconData, val label: String, val destination: String)

/** `.sidebar(Sidebar()…)`: the drawer's look, its logo and its footer. */
class SidebarSpec(
  val surface: SidebarSurface = SidebarSurface.card,
  val size: SidebarSize = SidebarSize.md,
  val contentAlignment: ContentAlignment = ContentAlignment.start,
  val searchable: Boolean = true,
  val themeToggle: Boolean = true,
  val logo: (@Composable () -> Unit)? = null,
  val logoLabel: String? = null,
  val onLogoPress: (() -> Unit)? = null,
  val header: (@Composable (Boolean) -> Unit)? = null,
  val footer: (@Composable (Boolean) -> Unit)? = null,
)

/**
 * Bloom's reveal drawer (`AppShellEngine`'s `drawer="reveal"`, `use-drawer-swipe`): 325 ms on
 * `cubic-bezier(0.42, 0, 0.58, 1)`; the page moves aside by the drawer's host plus 12, the rail
 * fades in and grows from 94%, a veil over the page.
 */
internal object DrawerMetrics {
  const val MS = 325
  val EASE = CubicBezierEasing(0.42f, 0f, 0.58f, 1f)
  /** `SIDEBAR_METRICS.md.expanded`: the rail's width. */
  val rail = 260.dp
  /** `revealOffset`: the drawer's host, the rail and 12 beside it. */
  val host = 272.dp
  /** The feed shell's page moves the host and 12 more. */
  val pageShift = 284.dp
  /** `revealGutter` (the shell's `gutter`, 12 by default): the host's room above and below, half of it before the rail. */
  val gutter = 12.dp
  /** The feed shell's page, inset above and below while the drawer is open (`feedInsetsStyle`). */
  val pageInset = 12.dp
  /** The sidebar's inset (`metrics.padding`) and the rows' (`expandedInset`). */
  val padding = 12.dp
  val rowInset = 2.dp
  /** A row (`md`): 9 around a 22 glyph, 8 to a `headline-medium` label, a pill 40 high. */
  val rowPad = 9.dp
  val rowIcon = 22.dp
  val rowGap = 8.dp
  val rowsGap = 4.dp
  /** The logo's lane (a row's square and its insets, 44) by its box's height (`SIDEBAR_LOGO_SIZE`), the
   * mark in it (28: "24–28 reads right"), and the close glyph. */
  val logoLane = 44.dp
  val logoBox = 36.dp
  val logoMark = 28.dp
  val close = 20.dp
}

/** The app's shell as the views below it see it: its places, and its drawer. */
@Stable
class AppShellState internal constructor() {
  internal var destinations: List<Destination> = emptyList()
  internal var action: ShellAction? = null
  internal var drawer: ShellDrawer = ShellDrawer.overlay
  internal var sidebar: SidebarSpec? = null

  /** Whether the drawer is open (the state it is moving to). */
  var open by mutableStateOf(false)
    internal set

  /** 0 closed, 1 open: the drawer's motion. */
  internal val amount = Animatable(0f)

  /** Whether there is a drawer to open: a row in it, or a sidebar given. */
  val available: Boolean get() = sidebar != null || destinations.any { it.inSidebar }

  fun setOpen(value: Boolean) {
    if (available) open = value
  }

  /** The places the bar shows, in order. */
  internal val barDestinations: List<Destination> get() = destinations.filter { it.bar }

  /** The drawer's rows, in order, each `sidebarAfter` one moved after the place it names. */
  internal val rows: List<Destination>
    get() {
      val shown = destinations.filter { it.inSidebar && it.label != null }.toMutableList()
      for (d in shown.filter { it.sidebarAfter != null }) {
        val anchor = shown.indexOfFirst { it.name == d.sidebarAfter }
        if (anchor < 0) continue
        shown.remove(d)
        shown.add(shown.indexOfFirst { it.name == d.sidebarAfter } + 1, d)
      }
      return shown
    }

  internal fun destination(name: String): Destination? = destinations.firstOrNull { it.name == name }

  internal companion object {
    /** The shell drawn (one per app): what `@Environment(\.sidebar)` above it still reaches. */
    @Volatile
    var current: AppShellState? = null
  }
}

/** The shell the view is drawn in, if any. */
val LocalAppShell = staticCompositionLocalOf<AppShellState?> { null }

/**
 * `@Environment(\.sidebar)`: the shell's sidebar as a view sees it (Bloom's `useAppShell()`):
 * whether it is a drawer here and open, and the actions that move it. Outside a shell it is
 * unavailable and its actions do nothing.
 */
@Stable
class ShellSidebar internal constructor(private val held: AppShellState?) {
  private val state: AppShellState? get() = held ?: AppShellState.current
  val isAvailable: Boolean get() = state?.available == true
  val isOpen: Boolean get() = state?.open == true

  fun toggle() {
    state?.let { it.setOpen(!it.open) }
  }

  fun open() {
    state?.setOpen(true)
  }

  fun close() {
    state?.setOpen(false)
  }
}

/** `@Environment(\.sidebar)`. */
val Environment.sidebar: ShellSidebar
  @Composable get() {
    val shell = LocalAppShell.current
    return remember(shell) { ShellSidebar(shell) }
  }

/** The route a destination's address opens on the stack in scope: `/` its root. */
internal fun routeOfHref(root: Any, href: String): Any? {
  val segments = href.substringBefore('?').split('/').filter { it.isNotEmpty() }.map { android.net.Uri.decode(it) }
  if (segments.isEmpty()) return root
  return (root as? Routable)?.routeTable?.route(segments)
}

/** Goes to a destination: its own press, else its address on the stack in front. */
internal fun go(destination: Destination) {
  val press = destination.onPress
  if (press != null) {
    press()
    return
  }
  val nav = Navigation.current ?: return
  val segments = destination.href.substringBefore('?').split('/').filter { it.isNotEmpty() }.map { android.net.Uri.decode(it) }
  nav.open(segments)
}

/**
 * `AppLayout { navigator }`: the app's shell on a phone (Bloom's `AppShell` below its sidebar's
 * breakpoint). Its destinations are the stack's bar and the drawer's rows; the drawer opens from
 * `@Environment(\.sidebar)` (the header's menu button) and closes on its veil, its ✕, a row, or Back.
 */
@Composable
fun AppLayout(
  destinations: List<Destination> = emptyList(),
  primaryAction: ShellAction? = null,
  drawer: ShellDrawer = ShellDrawer.overlay,
  sidebar: SidebarSpec? = null,
  onReselect: ((String) -> Unit)? = null,
  gutter: androidx.compose.ui.unit.Dp = DrawerMetrics.gutter,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val state = remember { AppShellState() }
  state.destinations = destinations
  state.action = primaryAction
  state.drawer = drawer
  state.sidebar = sidebar
  DisposableEffect(state) {
    AppShellState.current = state
    onDispose { if (AppShellState.current === state) AppShellState.current = null }
  }
  LaunchedEffect(state.open) {
    state.amount.animateTo(if (state.open) 1f else 0f, tween(DrawerMetrics.MS, easing = DrawerMetrics.EASE))
  }
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val dir = if (rtl) -1f else 1f
  val veil = if (LocalDark.current) Color.White.copy(alpha = 0.05f) else Color.Black.copy(alpha = 0.1f)
  Box(modifier.fillMaxSize().background(Colors.background)) {
    // The drawer: laid out only while it shows; drawn under the page that moves aside.
    if (state.amount.value > 0f || state.open) {
      Box(
        Modifier
          .width(DrawerMetrics.host)
          .fillMaxHeight()
          .windowInsetsPadding(WindowInsets.statusBars)
          .windowInsetsPadding(WindowInsets.navigationBars)
          .padding(top = gutter, bottom = gutter, start = gutter / 2)
          .semantics { if (!state.open) contentDescription = "" },
      ) {
        Box(
          Modifier
            .width(DrawerMetrics.rail)
            .fillMaxHeight()
            .graphicsLayer {
              val a = state.amount.value
              alpha = a
              scaleX = 0.94f + 0.06f * a
              scaleY = scaleX
              transformOrigin = TransformOrigin(if (rtl) 1f else 0f, 0.5f)
            },
        ) {
          DrawerSidebar(state)
        }
      }
    }
    // The page: moved aside as the drawer opens, and inset 12 above and below, under a veil that
    // closes it. As it opens, the page gives up the system bars' bands (React Native's shell sits
    // between them): clipped below the status bar and above the navigation bar.
    val density = androidx.compose.ui.platform.LocalDensity.current
    val statusBar = WindowInsets.statusBars.getTop(density).toFloat()
    val navigationBar = WindowInsets.navigationBars.getBottom(density).toFloat()
    Box(
      Modifier
        .fillMaxSize()
        .layout { measurable, constraints ->
          val inset = (DrawerMetrics.pageInset.toPx() * state.amount.value).toInt()
          val height = (constraints.maxHeight - inset * 2).coerceAtLeast(0)
          val placeable = measurable.measure(constraints.copy(minHeight = height, maxHeight = height))
          layout(constraints.maxWidth, constraints.maxHeight) {
            placeable.placeRelativeWithLayer(0, inset) {
              translationX = dir * DrawerMetrics.pageShift.toPx() * state.amount.value
            }
          }
        }
        .drawWithContent {
          val a = state.amount.value
          if (a == 0f) {
            drawContent()
          } else {
            clipRect(top = statusBar * a, bottom = size.height - navigationBar * a) { this@drawWithContent.drawContent() }
          }
        },
    ) {
      CompositionLocalProvider(LocalAppShell provides state) { content() }
      if (state.amount.value > 0f || state.open) {
        Box(
          Modifier
            .fillMaxSize()
            .graphicsLayer { alpha = state.amount.value }
            .background(veil)
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { state.setOpen(false) }
            .semantics {
              role = Role.Button
              contentDescription = "Close navigation"
            },
        )
      }
    }
  }
  // Back closes the drawer first: composed after the stack's, so it is asked first.
  BackHandler(enabled = state.open) { state.setOpen(false) }
}

/**
 * Rows `gap` apart, placed as Yoga places them on React Native: each at its offset rounded from the
 * running total, not each gap rounded (4 is 10.5 px at 2.625: the rows step 119 and 120, as RN's do,
 * not 121). The column's height is the same running total.
 */
private class YogaSpaced(private val gap: Dp) : Arrangement.Vertical {
  override val spacing: Dp = gap

  override fun Density.arrange(totalSize: Int, sizes: IntArray, outPositions: IntArray) {
    val step = gap.toPx()
    var y = 0f
    for (i in sizes.indices) {
      outPositions[i] = kotlin.math.round(y).toInt()
      y += sizes[i] + step
    }
  }
}

/**
 * A row's vertical padding rounded once with its content, as Yoga rounds a box's edges: 9 + 62 + 9 at
 * 2.625 is 109 px, where padding each side to a whole pixel made it 24 + 62 + 24.
 */
private fun Modifier.yogaVerticalPadding(pad: Dp): Modifier = layout { measurable, constraints ->
  val p = pad.toPx()
  val both = kotlin.math.round(2 * p).toInt()
  val inner = measurable.measure(
    constraints.copy(
      minHeight = (constraints.minHeight - both).coerceAtLeast(0),
      maxHeight = if (constraints.hasBoundedHeight) (constraints.maxHeight - both).coerceAtLeast(0) else constraints.maxHeight,
    ),
  )
  val height = kotlin.math.round(inner.height + 2 * p).toInt().coerceIn(constraints.minHeight, constraints.maxHeight)
  layout(inner.width, height) { inner.place(0, (height - inner.height) / 2) }
}

/** The drawer's column: its header (the logo and ✕), its rows, and its footer. */
@Composable
private fun DrawerSidebar(state: AppShellState) {
  val spec = state.sidebar ?: SidebarSpec()
  val m = DrawerMetrics
  val centred = spec.contentAlignment == ContentAlignment.center
  Column(Modifier.fillMaxSize().padding(horizontal = m.padding)) {
    // The header row: the mark in its 36 box, the ✕ at the end.
    Column(Modifier.fillMaxWidth().padding(top = m.padding, bottom = m.padding)) {
      val header = spec.header
      if (header != null) {
        header(false)
      } else {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
          val logo = spec.logo
          if (logo != null) {
            val press = spec.onLogoPress
            Box(
              Modifier
                .size(width = m.logoLane, height = m.logoBox)
                .then(
                  if (press != null) {
                    Modifier.clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {
                      state.setOpen(false)
                      press()
                    }
                  } else {
                    Modifier
                  },
                )
                .semantics { spec.logoLabel?.let { contentDescription = it } },
              contentAlignment = Alignment.Center,
            ) { CompositionLocalProvider(LocalIconSize provides m.logoMark) { logo() } }
          } else {
            Box(Modifier.size(0.dp))
          }
          Box(
            Modifier
              .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { state.setOpen(false) }
              .semantics {
                role = Role.Button
                contentDescription = "Close navigation"
              },
          ) { GlyphOf(Icons.close, m.close, Colors.muted) }
        }
      }
    }
    // The rows (and, centred, the room around them), scrolling when they outgrow it.
    Column(
      Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),
      verticalArrangement = if (centred) Arrangement.Center else Arrangement.Top,
    ) {
      Column(
        Modifier.fillMaxWidth().padding(horizontal = m.rowInset).padding(bottom = 8.dp),
        verticalArrangement = YogaSpaced(m.rowsGap),
      ) {
        val selected = selectedDestination(state)
        for (d in state.rows) {
          DrawerRow(d, d.name == selected) {
            state.setOpen(false)
            go(d)
          }
        }
      }
    }
    // The footer, pinned at the foot.
    val footer = spec.footer
    if (footer != null) {
      Column(Modifier.fillMaxWidth().padding(bottom = m.padding)) { footer(false) }
    }
  }
}

/** The destination in front: the pushed screen's, else the selected tab's. */
@Composable
private fun selectedDestination(state: AppShellState): String? {
  val nav = Navigation.current ?: return null
  val front = nav.top()?.route ?: nav.selected
  return state.destinations.firstOrNull { d ->
    !d.page && routeOfHref(nav.root, d.href).let { it != null && it == front }
  }?.name
}

/** A row: a pill 40 high, its glyph 22 and its `headline-medium` label; selected, the primary fill. */
@Composable
private fun DrawerRow(destination: Destination, selected: Boolean, onPress: () -> Unit) {
  val m = DrawerMetrics
  val fg = if (selected) Colors.onPrimary else Colors.muted
  Row(
    Modifier
      .fillMaxWidth()
      .heightIn(min = 40.dp)
      .clip(RoundedCornerShape(50))
      .then(if (selected) Modifier.background(Colors.primary) else Modifier)
      .clickable(onClick = onPress)
      .semantics {
        role = Role.Tab
        this.selected = selected
        destination.label?.let { contentDescription = it }
      }
      .padding(horizontal = m.rowPad)
      .yogaVerticalPadding(m.rowPad),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(m.rowGap),
  ) {
    Box(Modifier.size(m.rowIcon), contentAlignment = Alignment.Center) {
      val view = destination.iconView
      // The row's glyph, selected or not: Bloom's sidebar row draws `icon` (the bar takes `activeIcon`).
      val glyph = destination.icon
      when {
        view != null -> view(selected)
        glyph != null -> GlyphOf(glyph, m.rowIcon, fg)
      }
    }
    BasicText(
      destination.label ?: "",
      Modifier.weight(1f),
      // `headline-medium` with React Native's whole line height (`textStyleOf`), as a Text draws it.
      style = textStyleOf(Font.headline, androidx.compose.ui.unit.TextUnit.Unspecified)
        .copy(color = fg, fontWeight = FontWeight.Medium, fontFamily = BloomFonts.sans()),
      maxLines = 1,
      overflow = TextOverflow.Ellipsis,
    )
    val badge = destination.badge?.toInt() ?: 0
    if (badge > 0) {
      BasicText(
        if (badge > 99) "99+" else badge.toString(),
        Modifier.clip(RoundedCornerShape(50)).background(if (selected) Colors.onPrimary else Colors.primary).padding(horizontal = 6.dp, vertical = 1.dp),
        style = wholePx(atFontScale(Font.caption1).copy(color = if (selected) Colors.primary else Colors.onPrimary, fontWeight = FontWeight.SemiBold)),
      )
    }
  }
}

/** A FAB's silhouette: a squircle (Bloom's default), a rounded square, or a circle. */
enum class FabShape { circle, rounded, squircle }

/**
 * `FAB { Icon(.x); Text("Label") }`: Bloom's `Fab` (`src/fab`), its diameter by size (40, 48, 50,
 * 64), its glyph (20, 24, 26, 32) and, extended, its label 8 after the glyph, `(diameter − glyph) / 2`
 * in from each end. Solid in its tone, or in `.background(…)` and `.foregroundStyle(…)` when given
 * (a flat material: no lens, no shadow). `.collapsed()` keeps the glyph only.
 */
@Composable
fun FAB(
  shape: FabShape = FabShape.squircle,
  size: ControlSize = ControlSize.md,
  tint: Tone = Tone.primary,
  collapsed: Boolean = false,
  background: Color? = null,
  foreground: Color? = null,
  label: String? = null,
  onPress: () -> Unit = {},
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val (diameter, glyph) = when (size) {
    ControlSize.xs -> 40.dp to 20.dp
    ControlSize.sm -> 48.dp to 24.dp
    ControlSize.md -> 50.dp to 26.dp
    ControlSize.lg -> 64.dp to 32.dp
  }
  val corner = when (shape) {
    FabShape.circle -> diameter / 2
    else -> diameter * 0.28f
  }
  val fill = background ?: tint.color
  val fg = foreground ?: Colors.onPrimary
  val shapeOf = RoundedCornerShape(corner)
  Row(
    modifier
      .heightIn(min = diameter)
      .clip(shapeOf)
      .background(fill)
      .clickable(interactionSource = null, indication = null, onClick = onPress)
      .semantics {
        role = Role.Button
        label?.let { contentDescription = it }
      }
      .padding(horizontal = (diameter - glyph) / 2),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.Center,
  ) {
    CompositionLocalProvider(
      LocalForeground provides fg,
      LocalIconSize provides glyph,
      LocalFabLabel provides !collapsed,
      // `FAB_METRICS`' label: `headline-medium` at sm and md, `body-medium` at xs, `title-3-medium` at lg.
      LocalLabelType provides ((if (size == ControlSize.xs) Font.body else Font.headline) to FontWeight.Medium),
    ) { content() }
  }
}

/** Whether a FAB's `Text` child is drawn (its extended label), 8 after the glyph. */
internal val LocalFabLabel = staticCompositionLocalOf<Boolean?> { null }
