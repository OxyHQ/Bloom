// The app's chrome on Compose (ADR 0004's native host): Bloom's floating top toolbar (`TopToolbar`'s
// `floating` presentation: its controls as glass islands over the page), its button groups, and
// the floating bottom bar (`BottomBar` over `TabBar`: the glass capsule of the tabs with the
// selected tab's pill, and the primary action beside it), with the geometry of Bloom's React
// Native components, so the two draw the same app. The content scrolls under all of it: the
// chrome publishes the room it covers ([LocalChromeInsets]) and the runtime's scrolls keep their
// ends clear of it, as Bloom's `Screen` pads a scroll under its floating top toolbar and bar.
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.exclude
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.runtime.Stable
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.unit.LayoutDirection
import kotlin.math.roundToInt
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.layout.layout
import androidx.compose.ui.zIndex
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.max
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * The room the floating chrome covers at the ends of a screen's scroll. `underlay`: of `top`, the
 * part the scroll's first content runs under (`.topToolbarPlacement(.overlay)`: a profile's banner from
 * the screen's top, behind the top toolbar), while its sticky rows still pin below all of `top`.
 */
@Stable
data class ChromeInsets(
  val top: Dp = 0.dp,
  /** The part of the room at the foot that is known while composing (the app's bar under the screen, the system's bars). */
  val bottom: Dp = 0.dp,
  val underlay: Dp = 0.dp,
  val followBottomToolbar: Boolean = false,
  /** The part of [top] that is the status bar's own: the screen's content runs under it, from the window's top. */
  val status: Dp = 0.dp,
  /**
   * What a bottom toolbar over the content reserves at the scroll's end, in px, as of the call: its height as laid out (a composer that
   * grows with its text, the keyboard it rides). It is a function so that it is read where the room is used (a layout or a draw block),
   * never while composing: the toolbar changing height then lays the scroll's end out again and recomposes nothing. Read it through
   * [footPx].
   */
  val reserve: (() -> Int)? = null,
) {
  /** The whole room at the foot in px: [bottom] and what the bottom toolbar [reserve]s. Call it from a layout or a draw block. */
  fun footPx(density: androidx.compose.ui.unit.Density): Int = with(density) { bottom.roundToPx() } + (reserve?.invoke() ?: 0)
}

/** `Modifier.height`, with the height in px read when the box is laid out (not when it is composed): see [ChromeInsets.reserve]. */
internal fun Modifier.heightFrom(px: androidx.compose.ui.unit.Density.() -> Int): Modifier = layout { measurable, constraints ->
  val h = constraints.constrainHeight(px())
  val placeable = measurable.measure(constraints.copy(minHeight = h, maxHeight = h))
  layout(placeable.width, h) { placeable.placeRelative(0, 0) }
}

/** Padding at the foot from [px], read when it is laid out: the box keeps its content clear of the room without recomposing when the room moves. */
internal fun Modifier.footPadding(px: androidx.compose.ui.unit.Density.() -> Int): Modifier = layout { measurable, constraints ->
  val pad = px()
  val placeable = measurable.measure(constraints.copy(minHeight = (constraints.minHeight - pad).coerceAtLeast(0), maxHeight = if (constraints.hasBoundedHeight) (constraints.maxHeight - pad).coerceAtLeast(0) else constraints.maxHeight))
  layout(placeable.width, constraints.constrainHeight(placeable.height + pad)) { placeable.placeRelative(0, 0) }
}

/** `.topToolbarPlacement(…)`: the top toolbar keeps its room above the content, or paints over it. */
enum class ChromePlacement { inset, overlay }

/** A screen bottom toolbar hides, stays at its resting edge, or rides the IME. */
enum class BottomToolbarKeyboard { hide, visible, follow }

/** `.titleLayout(…)`: the title's visual beside the label (`inline`) or above it (`stacked`, which top-aligns the row's sides). */
enum class TitleLayout { inline, stacked }

/** `.titleAppearance(…)`: the label as plain text or in a glass capsule (over the visual's foot when stacked and centred). */
enum class TitleAppearance { plain, capsule }

/** The floating islands or a full-width navigation bar. */
enum class TopToolbarPresentation { floating, bar, navigation }

/**
 * `TopToolbar(…).titleReveal(…)`: when the top toolbar's title shows. `always` and `auto` (a top toolbar with no
 * docking row keeps its title): from the start. `onDock`: as the screen's first sticky row docks
 * under the top toolbar, with the top toolbar's opaque fill ([ScreenScroll.docked]). `onScroll`: as the page
 * scrolls under it.
 */
enum class TitleReveal { auto, always, onScroll, onDock }

/**
 * `.scrollEdge(…)`: the floating top toolbar's scrim over the content scrolled under it, the page's
 * colour solid over the status bar and fading across the top toolbar's row (Bloom's `EdgeScrim`).
 * `auto` fades it in over the first 20 of scroll, `always` keeps it, `none` draws none.
 *
 * `soft` is Apple's soft scroll edge, in the safe areas of both edges: no veil, no colour and no band, the content itself
 * goes to transparent at the window's top and bottom, over the status bar and cutout above and the gesture bar below, and
 * is whole from [SOFT_EDGE_EXTENSION] past each inset, so the page shows through and the toolbars and the composer, which have
 * their own glass, sit over whole content. The profile is a smoothstep (no slope where it starts and where it ends). `softToolbar`
 * is the same curve over the [SOFT_EDGE_TOOLBAR] above the top toolbar's foot instead (the first version). `soft` is the default
 * of a top toolbar whose screen says `.topToolbarPlacement(.overlay)`.
 */
enum class ScrollEdge { auto, always, none, soft, softToolbar }

/** How far past each safe-area inset the soft edge keeps fading (the fade is the inset plus this: about 100 dp on a Pixel's cutout). */
val SOFT_EDGE_EXTENSION = 40.dp

/** The length of `softToolbar`'s fade above the top toolbar's foot. */
val SOFT_EDGE_TOOLBAR = 56.dp

/** The placement of the screen's top toolbar, for a top toolbar that has no `.scrollEdge` of its own to choose its default by. */
internal val LocalTopToolbarPlacement = staticCompositionLocalOf { ChromePlacement.inset }

/** Set by the top toolbar to its edge when that is `soft` or `softToolbar`: the screen's chrome fades the content ([softEdges]). */
internal val LocalSoftEdge = staticCompositionLocalOf<androidx.compose.runtime.MutableState<ScrollEdge?>?> { null }

// The soft edge profile is `smoothstep` of SuggestionStackMotion.kt (the same curve, clamped to 0..1).

/**
 * The content taken to transparent at the top ([topFrom] to [topTo]: clear above `from`, whole below `to`) and at the bottom
 * ([bottomLength] up from the window's foot), on a smoothstep sampled at 17 stops, so that neither end has a slope: what the
 * page's own colour shows through, with no band of another colour (Apple's soft scroll edge). A null edge is left alone.
 */
internal fun Modifier.softEdges(topFrom: Dp?, topTo: Dp?, bottomLength: Dp?): Modifier =
  if (topTo == null && bottomLength == null) this
  else graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }.drawWithContent {
    drawContent()
    val h = size.height
    if (h <= 0f) return@drawWithContent
    val stops = ArrayList<Pair<Float, Color>>()
    val steps = 16
    if (topTo != null) {
      val from = (topFrom ?: 0.dp).toPx().coerceIn(0f, h)
      val to = topTo.toPx().coerceIn(from + 1f, h)
      for (i in 0..steps) stops.add(((from + (to - from) * i / steps) / h) to Color.Black.copy(alpha = smoothstep(i.toFloat() / steps)))
    } else stops.add(0f to Color.Black)
    if (bottomLength != null) {
      val length = bottomLength.toPx().coerceIn(1f, h)
      val last = stops.last().first
      for (i in 0..steps) {
        val at = ((h - length) + length * i / steps) / h
        stops.add(maxOf(at, last) to Color.Black.copy(alpha = 1f - smoothstep(i.toFloat() / steps)))
      }
    } else stops.add(1f to Color.Black)
    drawRect(
      brush = androidx.compose.ui.graphics.Brush.verticalGradient(colorStops = stops.toTypedArray(), startY = 0f, endY = h),
      blendMode = androidx.compose.ui.graphics.BlendMode.DstIn,
    )
  }

/**
 * The screen's scroll as its top toolbar reads it (Bloom's `ToolbarDockProvider`): the page's offset and
 * how far its first sticky row has docked under the top toolbar, 0 to 1 over the last 12 before it
 * pins. The screen's first vertical list (or scroll) speaks for it; both are read in a draw layer.
 */
class ScreenScroll {
  internal var offset: ScrollOffset? by mutableStateOf(null)
  internal var dock: (() -> Float)? by mutableStateOf(null)

  /** The page's scroll from its top, in px (0 at rest or with nothing registered). */
  fun offsetPx(): Float = offset?.px() ?: 0f

  /** The first sticky row's docking, 0 (below the top toolbar) to 1 (pinned under it). */
  fun docked(): Float = dock?.invoke() ?: 0f
}

/** The screen's [ScreenScroll], provided by [ScreenChrome] to its content and its top toolbar. */
val LocalScreenScroll = staticCompositionLocalOf<ScreenScroll?> { null }

/** Bloom's `DEFAULT_THRESHOLD`: the scroll over which `ScrollEdge.auto` fades its scrim in. */
private const val SCRIM_THRESHOLD = 20f

/** Bloom's `OUTER_INSET`: the scrim runs this far past the top toolbar's row. */
private val SCRIM_TAIL = 12.dp

/**
 * The chrome over the content in scope: a top toolbar at the top, the bar at the bottom. The runtime's
 * scrolls (`VirtualList`, `ScrollView`) pad their ends by it, so their first and last rows rest
 * clear of the chrome while the rows between scroll under it.
 */
val LocalChromeInsets = staticCompositionLocalOf { ChromeInsets() }

/**
 * Counts how often a runtime composable's body runs, for the performance checks (`perf-chrome-device.mjs`): off unless the device's
 * `log.tag.BloomRecompose` is `VERBOSE` (`adb shell setprop log.tag.BloomRecompose VERBOSE`, set before the app starts), in which
 * case each run of a probed body logs its site once the composition has applied. A screen should not recompose while its
 * chrome moves (a composer growing, the keyboard rising): the counts say whether it does.
 */
internal object RecomposeProbe {
  const val TAG = "BloomRecompose"
  val on: Boolean by lazy { android.util.Log.isLoggable(TAG, android.util.Log.VERBOSE) }

  /** Inline, so that it runs with its caller each time the caller recomposes (a call to a skippable function would be skipped). */
  @Composable
  inline fun hit(site: String) {
    if (on) androidx.compose.runtime.SideEffect { android.util.Log.v(TAG, site) }
  }
}

/** Bloom's floating chrome numbers (`src/tab-bar/shared.ts`, `src/top-toolbar`, `src/fab`). */
object ChromeMetrics {
  /** `EXPANDED_HEIGHT`: the bar's height, and the action's beside it. */
  val barHeight = 62.dp
  /** `HIGHLIGHT_INSET`: the selected tab's pill, in from the bar's wall on every side. */
  val highlightInset = 4.dp
  /** `ROW_PAD_H`: the tabs' row, in from the capsule's ends. */
  val rowPad = 4.dp
  /** `MAX_EXPANDED_ITEM_WIDTH`: a tab's comfortable width. */
  val bareCellWidth = 108.dp
  val bareRailHeight = 50.dp
  val bareHighlightWidth = 70.dp
  val bareHighlightHeight = 46.dp
  val bareBottomGap = 6.dp
  val maxItem = 88.dp
  /** `ICON_SIZE` and `LABEL_FONT_SIZE`, `LABEL_HEIGHT`, `ITEM_GAP`. */
  val tabIcon = 21.dp
  const val tabLabel = 9.5f
  val labelHeight = 13.dp
  val itemGap = 2.dp
  /** AppShell's `gutter` (8 in Mention): the bar's inset from the window's sides. */
  val barInset = 8.dp
  /** The bar's maximum width (`BottomBar`'s `maxWidth`). */
  val barMaxWidth = 560.dp
  /** The action's distance from the bar. */
  val actionGap = 10.dp
  /** `EDGE_GAP`: the least room under the bar where the window has no inset. */
  val edgeGap = 16.dp
  /** A FAB's corner: 28% of its side (`FAB_SHAPES.squircle`). */
  const val fabCorner = 0.28f
  /** The floating top toolbar's controls: Apple's bar buttons, 44 under a finger. */
  val control = 44.dp
  /** The top toolbar's row: below the status bar, and in from the sides. */
  val topToolbarTop = 6.dp
  /** A pushed screen's top toolbar sits this much lower than a tab page's (React Native's stack top toolbar on
   * the 8a: Profile's and Explore's controls 16 px below Home's). */
  val pushedLift = 6.dp
  /** A pushed screen's band also ends this much further below its controls: React Native's stack
   * top toolbar ends 68 below the status bar on the 8a (lift 6 + band 58 + 4), where a sticky row docks. */
  val pushedFoot = 4.dp
  val topToolbarStart = 12.dp
  val topToolbarEnd = 20.dp
  /** Between the top toolbar's islands. */
  val topToolbarGap = 8.dp
  /** A start-aligned title's inset after the leading controls' gap (`TITLE_PADDING`). */
  val titleInset = 4.dp
  /** What the top toolbar covers below the status bar: its row and the room under it. */
  val topToolbarBand = 58.dp
}

/** A tab of the bar: its title, its glyph and its selected glyph, or a view in the glyph's place. */
class BarItem(
  val title: String,
  val icon: IconData?,
  val activeIcon: IconData?,
  val glyph: (@Composable (selected: Boolean) -> Unit)? = null,
)

enum class BottomBarStyle { glass, bare }

/** The bar's primary action (Bloom's FAB beside the bar): its glyph and what it does. */
class BarAction(val label: String, val icon: IconData, val onPress: () -> Unit)

/** The bar's room above the window's bottom edge: the gesture area, never less than the edge gap. */
@Composable
fun barBottomGap(): Dp {
  val inset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
  return max(inset, ChromeMetrics.edgeGap)
}

/** What the bar covers above the window's bottom edge (its gap and its height; the bare bar's rail is its own, with a gap more). */
@Composable
fun barFootprint(appearance: BottomBarStyle = BottomBarStyle.glass): Dp =
  if (appearance == BottomBarStyle.bare) barBottomGap() + ChromeMetrics.bareBottomGap + ChromeMetrics.bareRailHeight
  else barBottomGap() + ChromeMetrics.barHeight

/**
 * Bloom's floating bottom bar: the tabs in one glass capsule (the window's lens: the content shows
 * through it as it scrolls under), the selected tab on a pill 4 in from the capsule's walls that
 * slides to a new tab, each tab its glyph (the selected one's filled form, in the accent colour)
 * over its label; and the action beside it, a squircle of the bar's height tinted in the accent.
 * The bar takes the window's width less the gutter on each side, up to 560, the tabs `88` each at
 * most. A tab's press selects it, with the bar's haptic tick.
 */
@Composable
fun FloatingBottomBar(
  items: List<BarItem>,
  selected: Int,
  onSelect: (Int) -> Unit,
  action: BarAction? = null,
  modifier: Modifier = Modifier,
  appearance: BottomBarStyle = BottomBarStyle.glass,
) {
  val m = ChromeMetrics
  val bare = appearance == BottomBarStyle.bare
  val railHeight = if (bare) m.bareRailHeight else m.barHeight
  val maxItem = if (bare) m.bareCellWidth else m.maxItem
  val bottom = barBottomGap() + if (bare) m.bareBottomGap else 0.dp
  BoxWithConstraints(modifier.fillMaxWidth().padding(bottom = bottom), contentAlignment = Alignment.BottomCenter) {
    val row = min(maxWidth, m.barMaxWidth)
    val actionSpace = if (action != null) m.barHeight + m.actionGap else 0.dp
    val navWidth = min(row - m.barInset * 2 - actionSpace, maxItem * items.size + m.rowPad * 2)
    FloatingRegion {
      Row(
        Modifier.width(row).padding(horizontal = m.barInset).height(if (action == null) railHeight else m.barHeight),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        if (items.isNotEmpty()) TabCapsule(items, selected, onSelect, Modifier.width(navWidth), appearance)
        if (action != null) {
          androidx.compose.foundation.layout.Spacer(Modifier.width(m.actionGap))
          BarActionButton(action)
        }
      }
    }
  }
}

@Composable
internal fun TabCapsule(items: List<BarItem>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier, appearance: BottomBarStyle) {
  val m = ChromeMetrics
  val tick = rememberSelectionTick()
  val choose by rememberUpdatedState(onSelect)
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val bare = appearance == BottomBarStyle.bare
  val railHeight = if (bare) m.bareRailHeight else m.barHeight
  val highlightHeight = if (bare) m.bareHighlightHeight else railHeight - m.highlightInset * 2
  var drag by remember(items.size) { mutableStateOf<Float?>(null) }
  val slide by androidx.compose.animation.core.animateFloatAsState(
    drag ?: selected.coerceAtLeast(0).toFloat(),
    animationSpec = if (drag != null) androidx.compose.animation.core.snap()
    else androidx.compose.animation.core.spring(dampingRatio = 0.82f, stiffness = 520f),
    label = "tab selection",
  )
  val surface = if (bare) Modifier else Modifier.bloomGlass(GlassValue.regular)
  BoxWithConstraints(modifier.height(railHeight).then(surface).pointerInput(items.size, rtl) {
    val pad = m.rowPad.toPx()
    fun index(x: Float): Float {
      val across = if (rtl) size.width - x else x
      return (((across - pad) * items.size / (size.width - 2 * pad).coerceAtLeast(1f)) - 0.5f)
        .coerceIn(0f, items.lastIndex.toFloat())
    }
    try {
      detectHorizontalDragGestures(
        onDragStart = { drag = index(it.x) },
        onDragCancel = { drag = null },
        onDragEnd = { drag?.roundToInt()?.let { choose(it) }; drag = null },
      ) { change, _ ->
        val next = index(change.position.x)
        if (next.roundToInt() != drag?.roundToInt()) tick()
        drag = next
        change.consume()
      }
    } finally { drag = null }
  }) {
    val item = (maxWidth - m.rowPad * 2) / items.size
    // The selected tab's pill: the material darkened (`shadow`: black at 10% light, 30% dark).
    if (selected >= 0 || drag != null) {
      val highlightWidth = if (bare) min(item, m.bareHighlightWidth) else item
      val shade = if (LocalDark.current) 0.3f else 0.1f
      Box(
        Modifier
          .offset(x = m.rowPad + item * slide + (item - highlightWidth) / 2, y = (railHeight - highlightHeight) / 2)
          .width(highlightWidth)
          .height(highlightHeight)
          .clip(RoundedCornerShape(50))
          .background(Color.Black.copy(alpha = shade)),
      )
    }
    Row(Modifier.fillMaxSize().padding(horizontal = m.rowPad), verticalAlignment = Alignment.CenterVertically) {
      for ((index, tab) in items.withIndex()) {
        val on = index == (drag?.roundToInt() ?: selected)
        // The tab in front is the accent's, on its plate or in its capsule (the Codex captures: violet, purple, green).
        val tint = if (on) Colors.primary else Colors.foreground
        Column(
          Modifier
            .width(item)
            .fillMaxHeight()
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {
              tick()
              onSelect(index)
            }
            .semantics {
              contentDescription = tab.title
              role = Role.Tab
              this.selected = index == selected
            },
          horizontalAlignment = Alignment.CenterHorizontally,
          verticalArrangement = Arrangement.Center,
        ) {
          Box(Modifier.size(m.tabIcon), contentAlignment = Alignment.Center) {
            val glyph = tab.glyph
            when {
              glyph != null -> glyph(on)
              else -> (if (on) tab.activeIcon ?: tab.icon else tab.icon)?.let { GlyphOf(it, m.tabIcon, tint) }
            }
          }
          if (!bare) {
            androidx.compose.foundation.layout.Spacer(Modifier.height(m.itemGap))
            BasicText(
              tab.title,
              Modifier.height(m.labelHeight),
              style = Font.caption2.copy(
                fontSize = m.tabLabel.sp,
                lineHeight = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = tint,
                fontFamily = BloomFonts.sans(),
              ),
              maxLines = 1,
              overflow = TextOverflow.Clip,
            )
          }
        }
      }
    }
    val hovered = drag?.roundToInt()
    if (bare && hovered != null) {
      Box(Modifier.offset(x = m.rowPad + item * hovered).width(item).layout { measurable, constraints ->
        val chip = measurable.measure(constraints.copy(minWidth = 0, maxWidth = maxOf(constraints.maxWidth, 160.dp.roundToPx()), minHeight = 0))
        layout(constraints.maxWidth, 0) { chip.place((constraints.maxWidth - chip.width) / 2, -chip.height - 8.dp.roundToPx()) }
      }.clearAndSetSemantics {}) {
        BasicText(items[hovered].title, Modifier.background(Colors.foreground, RoundedCornerShape(50)).padding(horizontal = 10.dp, vertical = 5.dp),
          style = Font.caption2.copy(fontFamily = BloomFonts.sans(), color = Colors.background, fontSize = 13.sp, fontWeight = FontWeight.SemiBold),
          maxLines = 1, overflow = TextOverflow.Ellipsis)
      }
    }
  }
}

/** The action beside the bar: a squircle of the bar's height, the accent's glass, its glyph on it. */
@Composable
private fun BarActionButton(action: BarAction) {
  FAB(label = action.label, onPress = action.onPress) { GlyphOf(action.icon, 26.dp, Colors.onPrimary) }
}

/** The same floating action as NavigationStack, including a view supplied by BottomBar.action. */
@Composable
fun FAB(modifier: Modifier = Modifier, label: String? = null, onPress: (() -> Unit)? = null, content: @Composable () -> Unit) {
  val side = ChromeMetrics.barHeight
  Row(
    modifier.height(side).defaultMinSize(minWidth = side)
      .bloomGlass(GlassValue.regular.tint(Colors.primary).interactive(), side * ChromeMetrics.fabCorner)
      .clickable(enabled = onPress != null, role = Role.Button, interactionSource = remember { MutableInteractionSource() }, indication = null) { onPress?.invoke() }
      .semantics { if (label != null) contentDescription = label }
      .padding(horizontal = 12.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    CompositionLocalProvider(LocalForeground provides Colors.onPrimary, LocalIconSize provides 26.dp, content = content)
  }
}

/** A glyph at a size in dp (the icon scale's sizes are tokens; the chrome's are Bloom's numbers). */
@Composable
internal fun GlyphOf(icon: IconData, size: Dp, color: Color) {
  Canvas(Modifier.size(size)) {
    val s = this.size.width / icon.width
    scale(s, s, pivot = Offset.Zero) {
      for (p in icon.parsed) {
        if (icon.stroke != null) {
          drawPath(p, color, style = androidx.compose.ui.graphics.drawscope.Stroke(width = icon.stroke))
        } else {
          drawPath(p, color)
        }
      }
    }
  }
}

/** Whether the views drawn are a top toolbar's controls (Bloom's floating size, glass islands). */
internal val LocalTopToolbarControls = staticCompositionLocalOf { false }
internal val LocalFloatingBottomToolbarInput = staticCompositionLocalOf { false }
internal val LocalBottomToolbarSearchControls = staticCompositionLocalOf { false }

/** Whether the views drawn are in a button group (one capsule: each button its segment). */
internal val LocalButtonGroup = staticCompositionLocalOf { false }

/**
 * Bloom's `TopToolbar`, its `floating` presentation: one row 6 below the screen's top (the status
 * bar's edge), the leading
 * controls from the start (12 in), the actions at the end (20 in), each an island of glass 44
 * high, 8 apart, and the title between them (centred in the room left, or at the start). Over the
 * content, which scrolls under it: the window draws its glass ([FloatingRegion]). `backLabel`: the
 * back button's accessible name (`.backLabel(…)`).
 */
@Composable
fun TopToolbar(
  title: String? = null,
  titleView: (@Composable () -> Unit)? = null,
  titleAlign: TextAlignment = TextAlignment.start,
  titleVisual: (@Composable () -> Unit)? = null,
  onTitle: (() -> Unit)? = null,
  titleLabel: String? = null,
  titleLayout: TitleLayout = TitleLayout.inline,
  titleAppearance: TitleAppearance = TitleAppearance.plain,
  leading: (@Composable () -> Unit)? = null,
  toolbar: (@Composable () -> Unit)? = null,
  onBack: (() -> Unit)? = null,
  backHidden: Boolean = false,
  backLabel: String = "Back",
  titleReveal: TitleReveal = TitleReveal.always,
  scrollEdge: ScrollEdge? = null,
  presentation: TopToolbarPresentation = TopToolbarPresentation.floating,
  modifier: Modifier = Modifier,
  search: (@Composable () -> Unit)? = null,
) {
  val m = ChromeMetrics
  RecomposeProbe.hit("TopToolbar")
  val expanded = androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
  val searching = search != null && expanded.value
  val pushed = LocalPushedScreen.current
  // A screen pushed over another draws Back by itself (SwiftUI's navigation bar does): the screen's
  // own `.onBack` when it has one, else the stack's, unless `.navigationBarBackButtonHidden()`.
  val back: (() -> Unit)? = onBack ?: if (pushed && !backHidden) ::dismiss else null
  val lift = if (pushed) m.pushedLift else 0.dp
  val foot = if (pushed) m.pushedFoot else 0.dp
  val scroll = LocalScreenScroll.current
  // The screen's first sticky row docks under the top toolbar (Bloom's `ToolbarDockProvider`): the
  // top toolbar's opaque fill follows it whatever `titleReveal` says, as `TopToolbar.tsx` draws its
  // dock fill; `titleReveal` drives the title alone.
  val docking = scroll?.dock != null
  // Behind the islands, from the window's top (over the status bar) to the top toolbar's foot: the
  // scrim (`.scrollEdge`), fading out as the top toolbar docks, and the docked top toolbar's opaque fill.
  val floating = presentation == TopToolbarPresentation.floating
  val stackedVisual = titleVisual != null && titleLayout == TitleLayout.stacked
  // A top toolbar over an overlay screen fades the content into the page by default (`soft`); the others keep the veil (`auto`).
  val edge = scrollEdge ?: if (LocalTopToolbarPlacement.current == ChromePlacement.overlay) ScrollEdge.soft else ScrollEdge.auto
  val softEdge = LocalSoftEdge.current
  androidx.compose.runtime.DisposableEffect(softEdge, edge, floating) {
    softEdge?.value = if (floating && (edge == ScrollEdge.soft || edge == ScrollEdge.softToolbar)) edge else null
    onDispose { softEdge?.value = null }
  }
  val progressive = floating && edge == ScrollEdge.auto
  if (scroll != null && (docking || !floating || (edge != ScrollEdge.none && edge != ScrollEdge.soft && edge != ScrollEdge.softToolbar))) {
    val status = WindowInsets.statusBars.union(WindowInsets.displayCutout).exclude(LocalAppConsumedInsets.current).asPaddingValues().calculateTopPadding()
    val fill = Colors.surfaceFill
    Box(
      Modifier.fillMaxWidth().layout { measurable, constraints ->
        val up = status.roundToPx()
        val tail = if (progressive) ProgressiveEdgeRamp.lengthDp.dp else SCRIM_TAIL
        val tall = up + (lift + m.topToolbarTop + m.control + tail).roundToPx()
        val placeable = measurable.measure(constraints.copy(minHeight = tall, maxHeight = tall))
        layout(placeable.width, 0) { placeable.place(0, -up) }
      },
    ) {
      if (!floating) {
        Box(Modifier.fillMaxWidth().height(status + lift + m.topToolbarBand + foot).background(fill))
      } else if (progressive) {
        ProgressiveScreenEdge(
          LocalScreenBackdrop.current, false,
          Modifier.fillMaxSize().graphicsLayer { alpha = if (docking) 1f - scroll.docked() else 1f },
          opacity = { if (docking) 1f - scroll.docked() else 1f },
        )
      } else if (edge == ScrollEdge.always) {
        Column(
          Modifier.fillMaxSize().graphicsLayer {
            alpha = if (docking) 1f - scroll.docked() else 1f
          },
        ) {
          Box(Modifier.fillMaxWidth().height(status).background(fill))
          EdgeScrim(color = fill, modifier = Modifier.height(lift + m.topToolbarTop + m.control + SCRIM_TAIL))
        }
      }
      if (docking) {
        // Bloom's docked fill: the top toolbar's own band, opaque once the row has docked.
        Box(
          Modifier
            .fillMaxWidth()
            .height(status + lift + m.topToolbarBand + foot)
            .graphicsLayer { alpha = scroll.docked() }
            .background(fill),
        )
      }
    }
  }
  FloatingRegion {
    CompositionLocalProvider(LocalTopToolbarControls provides true) {
      Layout(
        modifier = modifier.fillMaxWidth().padding(top = lift + m.topToolbarTop, start = m.topToolbarStart, end = m.topToolbarEnd).height(m.control),
        content = {
          Row(horizontalArrangement = Arrangement.spacedBy(m.topToolbarGap), verticalAlignment = Alignment.CenterVertically) {
            if (!searching) {
              if (back != null) TopToolbarIconButton(Icons.arrowLeft, backLabel, back)
              leading?.invoke()
            }
          }
          Box(
            contentAlignment = Alignment.Center,
            modifier = when {
              titleReveal == TitleReveal.onDock && scroll != null -> Modifier.graphicsLayer { alpha = scroll.docked() }
              titleReveal == TitleReveal.onScroll && scroll != null ->
                Modifier.graphicsLayer { alpha = (scroll.offsetPx() / SCRIM_THRESHOLD).coerceIn(0f, 1f) }
              else -> Modifier
            }.then(if (onTitle != null && !searching) Modifier.titlePress(titleLabel ?: title ?: "", onTitle) else Modifier),
          ) {
            when {
              searching -> Unit
              // A view in the title's place (an app's mark): drawn at the top toolbar's 28.
              titleView != null -> CompositionLocalProvider(LocalIconSize provides 28.dp) { titleView() }
              // React Native's TopToolbar title: a heading, `headline-medium` (16/22, 500) in
              // Bloom's display face, as React Native's `Text` draws a heading on a phone.
              title != null || titleVisual != null -> ToolbarIdentity(
                title, titleVisual, titleLayout, titleAppearance, titleAlign == TextAlignment.center,
              )
            }
          }
          Row(horizontalArrangement = Arrangement.spacedBy(m.topToolbarGap), verticalAlignment = Alignment.CenterVertically) {
            if (!searching) toolbar?.invoke()
            if (search != null) CompositionLocalProvider(LocalTopToolbarSearch provides expanded) { search() }
          }
        },
      ) { measurables, constraints ->
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val lead = measurables[0].measure(loose)
        val trail = measurables[2].measure(loose)
        val gap = m.topToolbarGap.roundToPx()
        val centred = titleAlign == TextAlignment.center
        // A start-aligned title follows the leading controls by the row's gap and its own inset
        // (Bloom's `START_GAP` + `TITLE_PADDING`: 12, at React Native's x on the 8a).
        val leadEnd = when {
          lead.width <= 0 -> 0
          centred -> lead.width + gap * 2
          else -> lead.width + gap + m.titleInset.roundToPx()
        }
        val room = (constraints.maxWidth - leadEnd - trail.width - (if (trail.width > 0) gap else 0)).coerceAtLeast(0)
        // A stacked identity hangs below the row: it is not held to the row's height.
        val mid = measurables[1].measure(loose.copy(maxWidth = room, maxHeight = if (stackedVisual) androidx.compose.ui.unit.Constraints.Infinity else loose.maxHeight))
        val h = constraints.maxHeight
        layout(constraints.maxWidth, h) {
          lead.place(0, (h - lead.height) / 2)
          trail.place(constraints.maxWidth - trail.width, (h - trail.height) / 2)
          val x = if (centred) leadEnd + (room - mid.width) / 2 else leadEnd
          // A stacked identity hangs from the row's top (the visual beside the controls, the label below them).
          mid.place(x, if (stackedVisual) 0 else (h - mid.height) / 2)
        }
      }
    }
  }
}

/**
 * A top toolbar's title block (`TopToolbarBase`'s `titleBlock`): the label in `headline-medium` and the app's
 * [visual] (an avatar, a cluster of them) beside it or, stacked, above it. A capsule is a glass island 24 round
 * around the label; under a centred stacked visual it rises over the visual's foot by an eighth of the visual's
 * height (12 at most), the label held clear of that overlap by the capsule's own padding.
 */
@Composable
private fun ToolbarIdentity(
  title: String?,
  visual: (@Composable () -> Unit)?,
  layout: TitleLayout,
  appearance: TitleAppearance,
  centred: Boolean,
) {
  val m = ChromeMetrics
  val stacked = layout == TitleLayout.stacked && visual != null
  val capsule = appearance == TitleAppearance.capsule
  val overlapping = stacked && centred && capsule
  var visualHeight by remember { mutableStateOf(0) }
  val density = androidx.compose.ui.platform.LocalDensity.current
  RecomposeProbe.hit("ToolbarIdentity")
  val overlap = minOf(12.dp, with(density) { (if (visualHeight > 0) visualHeight.toDp() else m.control) / 8 })
  val label: @Composable () -> Unit = {
    if (title != null) {
      BasicText(
        title,
        style = Font.headlineMedium.copy(color = Colors.foreground, fontFamily = BloomFonts.display()),
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
      )
    }
  }
  val named: @Composable () -> Unit = {
    when {
      title == null -> Unit
      capsule -> Box(
        Modifier
          .then(if (overlapping) Modifier.layout { measurable, constraints ->
            val placeable = measurable.measure(constraints)
            layout(placeable.width, (placeable.height - overlap.roundToPx()).coerceAtLeast(0)) { placeable.place(0, 0) }
          } else Modifier)
          .bloomGlass(GlassValue.regular, 24.dp)
          .heightIn(min = if (overlapping) 40.dp else if (stacked) 0.dp else m.control)
          .padding(
            start = if (overlapping) 13.dp else if (stacked) 10.dp else 14.dp,
            end = if (overlapping) 13.dp else if (stacked) 10.dp else 14.dp,
            top = if (overlapping) overlap + 0.dp else if (stacked) 4.dp else 6.dp,
            bottom = if (overlapping) 6.dp else if (stacked) 4.dp else 6.dp,
          ),
        contentAlignment = Alignment.Center,
      ) { label() }
      else -> label()
    }
  }
  if (visual == null) {
    named()
  } else if (stacked) {
    Column(
      horizontalAlignment = if (centred) Alignment.CenterHorizontally else Alignment.Start,
      verticalArrangement = Arrangement.spacedBy(if (overlapping) 0.dp else 4.dp),
    ) {
      Box(
        Modifier
          .onSizeChanged { visualHeight = it.height }
          .then(if (overlapping) Modifier.heightIn(min = m.control).zIndex(1f) else Modifier.padding(top = 0.dp)),
        contentAlignment = Alignment.Center,
      ) { visual() }
      named()
    }
  } else {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      visual()
      named()
    }
  }
}

/** A top toolbar's icon control: a 44 circle of glass with its glyph (Bloom's `Button iconOnly`). */
/**
 * `.titleAction { … }`: the whole title (its visual, its capsule and its label) is one button, at least 44 dp each way (the toolbar's
 * own buttons' size), a press shown as the toolbar's buttons show theirs (a small scale and dimming while the finger is down), announced
 * as a button named by [label] (the title by default).
 */
@Composable
private fun Modifier.titlePress(label: String, onPress: () -> Unit): Modifier {
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  return this
    .sizeIn(minWidth = 44.dp, minHeight = 44.dp)
    .graphicsLayer {
      val scale = if (pressed) 0.96f else 1f
      scaleX = scale
      scaleY = scale
      alpha = if (pressed) 0.85f else 1f
    }
    .clickable(interactionSource = source, indication = null, onClick = onPress)
    // One node: the label and a button's role, over what is inside it (the visual and the text are not read again).
    .clearAndSetSemantics {
      if (label.isNotEmpty()) contentDescription = label
      role = Role.Button
    }
}

@Composable
fun TopToolbarIconButton(icon: IconData, label: String, onPress: () -> Unit) =
  TopToolbarIconButton(icon, label, true, onPress)

@Composable
internal fun TopToolbarIconButton(icon: IconData, label: String, enabled: Boolean, onPress: () -> Unit) {
  val m = ChromeMetrics
  Box(
    Modifier
      .size(if (LocalBottomToolbarSearchControls.current) Space._36 else m.control)
      .then(if (LocalButtonGroup.current) Modifier else Modifier.bloomGlass(GlassValue.regular.interactive()))
      .clickable(enabled = enabled, interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onPress)
      .semantics {
        contentDescription = label
        role = Role.Button
      },
    contentAlignment = Alignment.Center,
  ) {
    GlyphOf(icon, 22.dp, Colors.foreground)
  }
}

/** The bottom toolbar arranges controls while ScreenChrome owns keyboard and safe-area placement. */
@Composable
fun BottomToolbar(
  presentation: TopToolbarPresentation = TopToolbarPresentation.bar,
  actions: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit = {},
) {
  val floating = presentation == TopToolbarPresentation.floating
  CompositionLocalProvider(LocalTopToolbarControls provides floating, LocalFloatingBottomToolbarInput provides floating) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      content()
      if (actions != null) { Spacer(Modifier.weight(1f)); actions() }
    }
  }
}

/**
 * `ButtonGroup { … }`: Bloom's `Button.Group`, its buttons in one capsule: in a floating top toolbar one
 * island of glass 44 high, each button a segment of it (its label at the body's medium weight, an
 * icon alone a 44 square), a hairline between them.
 */
@Composable
fun ButtonGroup(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val topToolbar = LocalTopToolbarControls.current
  val h = if (topToolbar) ChromeMetrics.control else 36.dp
  Row(
    modifier.height(h).bloomGlass(GlassValue.regular),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    CompositionLocalProvider(LocalButtonGroup provides true) {
      GroupSegments(content)
    }
  }
}

/** The group's segments, a hairline between each two (Bloom's `dividers`), 60% of the group's height. */
@Composable
private fun GroupSegments(content: @Composable () -> Unit) {
  val line = Colors.foreground.copy(alpha = if (LocalDark.current) 0.2f else 0.14f)
  val cuts = remember { mutableListOf<Int>() }
  Layout(
    content,
    Modifier.drawBehind {
      val h = size.height * 0.6f
      val top = (size.height - h) / 2f
      for (x in cuts) drawRect(line, topLeft = Offset(x.toFloat(), top), size = Size(1.dp.toPx(), h))
    },
  ) { measurables, constraints ->
    val loose = constraints.copy(minWidth = 0)
    val placeables = measurables.map { it.measure(loose) }
    val divider = 1.dp.roundToPx()
    val width = placeables.sumOf { it.width } + divider * (placeables.size - 1).coerceAtLeast(0)
    val h = constraints.maxHeight
    cuts.clear()
    layout(width, h) {
      var x = 0
      for ((i, p) in placeables.withIndex()) {
        p.place(x, (h - p.height) / 2)
        x += p.width
        if (i < placeables.lastIndex) {
          cuts.add(x)
          x += divider
        }
      }
    }
  }
}

/**
 * A button in a top toolbar or a group: its segment's look, no body of its own in a group (the island's
 * glass is its body), its own island of glass alone. A glyph alone is a 44 square; with a label,
 * 12 in from each side.
 */
@Composable
internal fun ChromeButton(content: @Composable () -> Unit, onPress: (() -> Unit)?, modifier: Modifier = Modifier, pressed: Boolean? = null, decoration: (@Composable () -> Unit)? = null) {
  val m = ChromeMetrics
  val grouped = LocalButtonGroup.current
  // Pressed (`.pressed(on)`): the segment's selected paint, the muted fill under the group's glass
  // (Profile's poke, pixel-checked against React Native on the 8a).
  val on = pressed == true
  val state = if (pressed != null) Modifier.semantics { this.toggleableState = androidx.compose.ui.state.ToggleableState(on) } else Modifier
  val fill = if (on) Modifier.background(Colors.mutedFill, androidx.compose.foundation.shape.CircleShape) else Modifier
  val body = (if (grouped) modifier else modifier.bloomGlass(GlassValue.regular.interactive())).then(fill).then(state)
  Layout(
    content = {
      if (decoration != null) ButtonDecoration(Modifier, decoration)
      CompositionLocalProvider(
        LocalForeground provides Colors.foreground,
        LocalIconSize provides 20.dp,
        LocalLabelType provides (Font.lg to FontWeight.Medium),
      ) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) { content() }
      }
    },
    modifier = if (onPress == null) body else body.clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onPress),
  ) { measurables, constraints ->
    val inner = measurables.last().measure(constraints.copy(minWidth = 0, minHeight = 0))
    val side = m.control.roundToPx()
    val pad = 12.dp.roundToPx()
    // A glyph alone (no wider than a glyph and its room) sits in a square.
    val width = if (inner.width <= 24.dp.roundToPx()) side else inner.width + pad * 2
    val light = if (decoration == null) null else measurables.first().measure(androidx.compose.ui.unit.Constraints.fixed(width, side))
    layout(width, side) {
      light?.place(0, 0)
      inner.place((width - inner.width) / 2, (side - inner.height) / 2)
    }
  }
}

/**
 * The type a control's label takes when its text names none (a top toolbar button's label: the size
 * rung `lg` at the medium weight, Bloom's floating `Button`, measured against React Native on the 8a).
 */
val LocalLabelType = staticCompositionLocalOf<Pair<androidx.compose.ui.text.TextStyle, FontWeight>?> { null }

/** The size a top toolbar's glyph is drawn at (an `Icon` in a top toolbar control). */
internal val LocalIconSize = staticCompositionLocalOf<Dp?> { null }

/**
 * A screen's floating chrome ([ScreenChromeBody]) and its `.underlay(…)`: a layer behind the whole screen, the system bars' room
 * included. A screen the navigation stack draws leaves the bars' room clear around its content, so its underlay is handed up
 * to the stack's screen ([LocalScreenUnderlay]), which draws it across the whole window under the padding; with none there
 * (the app's root view) the chrome draws it in a box of the whole window around its own padded body.
 */
@Composable
fun ScreenChrome(
  topToolbar: (@Composable () -> Unit)?,
  ownScreen: Boolean = false,
  background: Color? = null,
  bottomToolbar: (@Composable () -> Unit)? = null,
  replacesBottomBar: Boolean = false,
  topToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarKeyboard: BottomToolbarKeyboard = BottomToolbarKeyboard.hide,
  // `keyboardGap`: with `follow`, the room (dp) the bar keeps between itself and the keyboard.
  bottomToolbarKeyboardGap: Number = 8,
  bottomToolbarScrollEdge: ScrollEdge = ScrollEdge.auto,
  progressiveTopToolbar: Boolean = topToolbar != null,
  underlay: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  if (underlay == null) {
    ScreenChromeBody(topToolbar = topToolbar, ownScreen = ownScreen, background = background, bottomToolbar = bottomToolbar, replacesBottomBar = replacesBottomBar, topToolbarPlacement = topToolbarPlacement, bottomToolbarPlacement = bottomToolbarPlacement, bottomToolbarKeyboard = bottomToolbarKeyboard, bottomToolbarKeyboardGap = bottomToolbarKeyboardGap, bottomToolbarScrollEdge = bottomToolbarScrollEdge, progressiveTopToolbar = progressiveTopToolbar, modifier = modifier, content = content)
    return
  }
  val host = LocalScreenUnderlay.current
  if (host != null) {
    val latest by androidx.compose.runtime.rememberUpdatedState(underlay)
    androidx.compose.runtime.DisposableEffect(host) {
      host.value = { latest() }
      onDispose { host.value = null }
    }
    ScreenChromeBody(topToolbar = topToolbar, ownScreen = ownScreen, background = background, bottomToolbar = bottomToolbar, replacesBottomBar = replacesBottomBar, topToolbarPlacement = topToolbarPlacement, bottomToolbarPlacement = bottomToolbarPlacement, bottomToolbarKeyboard = bottomToolbarKeyboard, bottomToolbarKeyboardGap = bottomToolbarKeyboardGap, bottomToolbarScrollEdge = bottomToolbarScrollEdge, progressiveTopToolbar = progressiveTopToolbar, modifier = modifier, content = content)
  } else {
    Box(Modifier.fillMaxSize()) {
      ScreenUnderlay(underlay)
      ScreenChromeBody(topToolbar = topToolbar, ownScreen = ownScreen, background = background, bottomToolbar = bottomToolbar, replacesBottomBar = replacesBottomBar, topToolbarPlacement = topToolbarPlacement, bottomToolbarPlacement = bottomToolbarPlacement, bottomToolbarKeyboard = bottomToolbarKeyboard, bottomToolbarKeyboardGap = bottomToolbarKeyboardGap, bottomToolbarScrollEdge = bottomToolbarScrollEdge, progressiveTopToolbar = progressiveTopToolbar, modifier = modifier, content = content)
    }
  }
}

/**
 * A screen's floating chrome: its content edge to edge, the top toolbar over its top, and the room the
 * top toolbar covers added to the insets in scope, so the content's scroll starts below it. `bottomToolbar`:
 * the screen's own bar at its foot, over the content, its measured height added to the bottom
 * inset; with `replacesBottomBar`, the app's bottom bar steps aside while the screen is in front.
 * `topToolbarPlacement = overlay`: the content's first view starts under the top toolbar ([ChromeInsets.underlay]).
 */
@Composable
private fun ScreenChromeBody(
  topToolbar: (@Composable () -> Unit)?,
  ownScreen: Boolean = false,
  background: Color? = null,
  bottomToolbar: (@Composable () -> Unit)? = null,
  replacesBottomBar: Boolean = false,
  topToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarKeyboard: BottomToolbarKeyboard = BottomToolbarKeyboard.hide,
  // `keyboardGap`: with `follow`, the room (dp) the bar keeps between itself and the keyboard.
  bottomToolbarKeyboardGap: Number = 8,
  bottomToolbarScrollEdge: ScrollEdge = ScrollEdge.auto,
  progressiveTopToolbar: Boolean = topToolbar != null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  // `.ownScreen()`: a surface of its own, drawn as it is, under the status bar, with no chrome.
  val own = LocalOwnScreen.current
  if (own != null) {
    androidx.compose.runtime.DisposableEffect(own, ownScreen) {
      own.value = ownScreen
      onDispose { own.value = false }
    }
  }
  // `.replacesBottomBar()`: the tab page's bar steps aside from the screen's first frame (the
  // state is the page's, read by the bar as it draws).
  val replaced = LocalBarReplaced.current
  val replacing = bottomToolbar != null && replacesBottomBar
  if (replaced != null) {
    if (replaced.value != replacing) replaced.value = replacing
    androidx.compose.runtime.DisposableEffect(replaced) { onDispose { replaced.value = false } }
  }
  // `.screenBackground(…)`: the screen's own fill, behind its top toolbar and content (a reel's black).
  val filled = if (background != null) modifier.background(background) else modifier
  val safeTop = WindowInsets.statusBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)
  // A screen with a top toolbar draws its content from the window's top, under the status bar, as the web's
  // page runs under its chrome: the stack's screen leaves the status bar to it, the content's first row starts
  // below it ([ChromeInsets.status]) and the top toolbar sits below it.
  val edge = LocalScreenEdge.current
  val outer = LocalChromeInsets.current
  val behindStatus = topToolbar != null && !ownScreen && edge != null
  androidx.compose.runtime.DisposableEffect(behindStatus, edge) {
    if (behindStatus) edge?.value = true
    onDispose { if (behindStatus) edge?.value = false }
  }
  // A screen within one that already draws under the status bar (its first rows are inset by it) leaves it alone.
  // A chrome with no top toolbar of its own (a bottom toolbar around a thread) leaves the status bar to the screen within it
  // that declares one: that screen's content runs under the bar, and padding it here would clip the content at the inset.
  val withinDrawsBehind = topToolbar == null && edge?.value == true
  val screen = if (ownScreen || behindStatus || withinDrawsBehind || outer.status > 0.dp) filled else filled.windowInsetsPadding(safeTop)
  if ((topToolbar == null && bottomToolbar == null) || ownScreen) {
    Box(screen.fillMaxSize()) {
      content()
    }
    return
  }
  RecomposeProbe.hit("ScreenChromeBody")
  val density = androidx.compose.ui.platform.LocalDensity.current
  // The bottom toolbar's room from its top to the screen's foot (the app's bar under it, the navigation bar), in px. Written when the
  // toolbar is laid out and read only in layout and draw blocks (never while composing): a composer growing line by line, or the
  // keyboard rising under it frame by frame, moves the content's end without recomposing the screen.
  val bottomToolbarRoom = remember { androidx.compose.runtime.mutableIntStateOf(0) }
  val clearancePx = with(density) { BOTTOM_TOOLBAR_CLEARANCE.roundToPx() }
  // Bloom's Screen hides its bottom toolbar while the software keyboard is up (`bottomBarKeyboardBehavior`
  // 'hide', its default): a signed-out banner never rides above the keyboard, and the room it kept
  // is the content's again.
  val ime = WindowInsets.ime
  val keyboardUp by remember(ime, density) { androidx.compose.runtime.derivedStateOf { ime.getBottom(density) > 0 } }
  // A bottom toolbar that hides while the keyboard is up must not hide the field being typed in: the
  // keyboard rises because a field of the toolbar took focus (a composer), and removing the toolbar
  // would take the focus, and with it the keyboard, away on the same frame. While focus is inside it,
  // it rides above the keyboard, as `follow` does.
  var typingInBottomToolbar by remember { mutableStateOf(false) }
  val keyboardPolicy =
    if (typingInBottomToolbar && bottomToolbarKeyboard == BottomToolbarKeyboard.hide) BottomToolbarKeyboard.follow
    else bottomToolbarKeyboard
  val showsBottomToolbar = bottomToolbar != null && (keyboardPolicy != BottomToolbarKeyboard.hide || !keyboardUp)
  val overlaysBottomToolbar = showsBottomToolbar && bottomToolbarPlacement == ChromePlacement.overlay
  val bottomSystem = WindowInsets.navigationBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Bottom)
  val bottomToolbarInsets = if (keyboardPolicy == BottomToolbarKeyboard.follow) bottomSystem.union(ime) else bottomSystem
  // What the top toolbar reads of the page: its scroll and its first sticky row's docking.
  val scroll = remember { ScreenScroll() }
  // The screen's room starts below the status bar (the stack's `Screen`): the top toolbar's band.
  // A pushed screen's band is lower and deeper (React Native's stack top toolbar): its sticky row docks there.
  val pushed = LocalPushedScreen.current
  val band = if (pushed) ChromeMetrics.pushedLift + ChromeMetrics.topToolbarBand + ChromeMetrics.pushedFoot else ChromeMetrics.topToolbarBand
  val statusTop = if (behindStatus) WindowInsets.statusBars.union(WindowInsets.displayCutout).exclude(LocalAppConsumedInsets.current).asPaddingValues().calculateTopPadding() else 0.dp
  val top = if (topToolbar != null) outer.top + statusTop + band else outer.top
  // The edge veil and all optical chrome sample the same content layer. The content
  // itself never receives this reference, so glass cannot record itself recursively.
  val api = android.os.Build.VERSION.SDK_INT
  val opticalBottomToolbar = overlaysBottomToolbar && bottomToolbarScrollEdge != ScrollEdge.none && bottomToolbarScrollEdge != ScrollEdge.soft && bottomToolbarScrollEdge != ScrollEdge.softToolbar
  val followsIme = overlaysBottomToolbar && keyboardPolicy == BottomToolbarKeyboard.follow
  val reserve = remember(clearancePx) { { bottomToolbarRoom.intValue + clearancePx } }
  val needsSource = (api >= 31 && ((progressiveTopToolbar && topToolbar != null) || opticalBottomToolbar)) ||
    (api >= 33 && (topToolbar != null || showsBottomToolbar))
  val backdrop = if (needsSource) {
    val layer = androidx.compose.ui.graphics.rememberGraphicsLayer()
    val base = background ?: LocalBacking.current ?: Colors.page
    remember(layer, base) { ScreenBackdrop(layer, base) }
  } else null
  // Whether the top toolbar says `soft`: the content fades into the page under it (`LocalSoftEdge`, set by the top toolbar).
  val softEdge = remember { mutableStateOf<ScrollEdge?>(null) }
  val topSoft = if (topToolbar != null) softEdge.value else null
  // Both edges, in the safe areas: the bottom's too when the bottom toolbar asks for `soft`, or the top's is `soft`.
  val bottomSoft = bottomToolbarScrollEdge == ScrollEdge.soft || topSoft == ScrollEdge.soft || topSoft == ScrollEdge.softToolbar
  val insetTop = if (behindStatus) WindowInsets.statusBars.union(WindowInsets.displayCutout).exclude(LocalAppConsumedInsets.current).asPaddingValues().calculateTopPadding() else null
  val insetBottom = bottomSystem.asPaddingValues().calculateBottomPadding()
  val reachesFoot = !(showsBottomToolbar && !overlaysBottomToolbar)
  val maskFrom = if (topSoft == ScrollEdge.softToolbar) (top - SOFT_EDGE_TOOLBAR).coerceAtLeast(0.dp) else 0.dp
  val maskTo = when {
    topSoft == ScrollEdge.softToolbar -> top
    topSoft == ScrollEdge.soft && insetTop != null -> insetTop + SOFT_EDGE_EXTENSION
    else -> null
  }
  val maskBottom = if (bottomSoft && reachesFoot) insetBottom + SOFT_EDGE_EXTENSION else null
  val edgeMask = Modifier.softEdges(maskFrom, maskTo, maskBottom)
  Box(screen.fillMaxSize()) {
    CompositionLocalProvider(
      LocalSoftEdge provides softEdge,
      LocalTopToolbarPlacement provides topToolbarPlacement,
      LocalChromeInsets provides outer.copy(
        top = top,
        // The inset bottom toolbar shortens the viewport. Overlay keeps it full height and reserves
        // enough at the scroll's end for the final message to clear the bottom toolbar.
        followBottomToolbar = followsIme,
        bottom = if (overlaysBottomToolbar || showsBottomToolbar) 0.dp else outer.bottom,
        reserve = if (overlaysBottomToolbar) reserve else if (showsBottomToolbar) null else outer.reserve,
        underlay = if (topToolbar != null && topToolbarPlacement == ChromePlacement.overlay) top - outer.top - statusTop else 0.dp,
        status = outer.status + statusTop,
      ),
      // A screen within this one does not speak for the page's bar.
      LocalBarReplaced provides null,
      LocalScreenBackdrop provides null,
      LocalScreenScroll provides scroll,
    ) {
      if (showsBottomToolbar || backdrop != null) {
        val viewport = if (showsBottomToolbar && !overlaysBottomToolbar) Modifier.footPadding { reserve() } else Modifier
        Box(Modifier.fillMaxSize().then(edgeMask).recordScreenBackdrop(backdrop).then(viewport)) { content() }
      } else {
        Box(Modifier.fillMaxSize().then(edgeMask)) { content() }
      }
    }
    CompositionLocalProvider(LocalScreenScroll provides scroll, LocalScreenBackdrop provides backdrop, LocalSoftEdge provides softEdge, LocalTopToolbarPlacement provides topToolbarPlacement) {
      if (topToolbar != null && behindStatus) {
        Box(Modifier.windowInsetsPadding(WindowInsets.statusBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Top))) { topToolbar() }
      } else {
        topToolbar?.invoke()
      }
    }
    if (showsBottomToolbar) {
      // At the foot of the room in scope: above the app's bar, or in its place.
      // Above the navigation bar where nothing below has kept it clear (a tab page; a pushed screen's
      // layer already has): React Native's main panel ends above it, and the banner pads its own foot.
      Box(
        Modifier
          .align(Alignment.BottomCenter)
          .fillMaxWidth()
          .onSizeChanged { bottomToolbarRoom.intValue = it.height },
      ) {
        if (opticalBottomToolbar && backdrop != null) {
          Box(Modifier.matchParentSize().then(if (followsIme) Modifier.windowInsetsPadding(ime) else Modifier)) {
            // The bottom system inset remains part of the optical band only while
            // uncovered by the IME. The buttons use their original inset and hit boxes.
            // The reader's transition begins above the whole measured bottom toolbar. The optical
            // paint extends beyond its slot, without increasing the keyboard or scroll inset. Its height is
            // read at layout: the keyboard rising changes it every frame, and nothing recomposes.
            ProgressiveScreenEdge(backdrop, true, Modifier.align(Alignment.BottomCenter).fillMaxWidth()
              .wrapContentHeight(Alignment.Bottom, unbounded = true)
              .heightFrom {
                val keyboard = if (followsIme) ime.getBottom(this) else 0
                (bottomToolbarRoom.intValue - keyboard).coerceAtLeast(0) + ProgressiveEdgeRamp.lengthDp.dp.roundToPx()
              })

          }
        }
        Box(
          Modifier.fillMaxWidth()
            .onFocusChanged { typingInBottomToolbar = it.hasFocus }
            // The room under the bar is the largest of the system's, the keyboard's (while it follows) and the app's own bar under the
            // screen (`outer.bottom`): one continuous value, so the bar rides the keyboard down to the foot of the tab bar and stops
            // there, instead of dropping through the tab bar when the keyboard leaves and jumping back above it.
            .windowInsetsPadding(bottomToolbarInsets.union(WindowInsets(bottom = outer.bottom)))
            // Riding the keyboard, a gap of its own (Apple's and ChatGPT's composers do not touch it): it grows from nothing as the
            // keyboard rises past the app's bar and shrinks to nothing as it goes back, with no step when it leaves.
            .then(if (keyboardPolicy == BottomToolbarKeyboard.follow) Modifier.layout { measurable, constraints ->
              val placeable = measurable.measure(constraints)
              val floor = outer.bottom.roundToPx()
              val room = (ime.getBottom(this) - floor).coerceAtLeast(0)
              val extra = minOf(bottomToolbarKeyboardGap.toFloat().dp.roundToPx(), room)
              layout(placeable.width, placeable.height + extra) { placeable.placeRelative(0, 0) }
            } else Modifier),
        ) {
          CompositionLocalProvider(LocalScreenBackdrop provides backdrop) { bottomToolbar() }
        }
      }
    }
  }
}

/**
 * `.underlay(…)`: a layer behind the whole screen, its toolbars included, that is read as a picture (a wallpaper): it is in no
 * accessibility tree.
 */
/** The underlay the screen in scope draws behind its padded content (set by the chrome, read by the stack's [Screen]). */
internal val LocalScreenUnderlay = androidx.compose.runtime.staticCompositionLocalOf<androidx.compose.runtime.MutableState<(@Composable () -> Unit)?>?> { null }

@Composable
internal fun BoxScope.ScreenUnderlay(content: @Composable () -> Unit) {
  Box(Modifier.matchParentSize().clearAndSetSemantics { }) { content() }
}

/** Bloom's Screen `contentClearance`: the room between an inset bottom toolbar and the content above it. */
private val BOTTOM_TOOLBAR_CLEARANCE = 16.dp

/** A glyph painted in its own colours (an agent's likeness), drawn where an `Icon` is. */
class PaintedIcon(private val paint: @Composable (Dp, Modifier) -> Unit) : IconData(emptyList(), 24f, 24f, null) {
  @Composable
  fun Draw(size: Dp, modifier: Modifier) = paint(size, modifier)
}

/**
 * The glyphs an `Icon("name")` draws by name: an app's own marks (its logo, registered by its host
 * at start) and the painted ones Bloom's icon set has no path for (`"agentAvatar"`: Bloom's agent
 * avatar at icon size, the default agent's likeness, as a top toolbar's "Ask" button carries it).
 */
object AppGlyphs {
  private val byName = java.util.concurrent.ConcurrentHashMap<String, IconData>()

  init {
    byName["agentAvatar"] = PaintedIcon { size, modifier -> AgentGlyph(size, modifier) }
  }

  /** Registers `glyph` as `name` (the host's own marks). */
  fun register(name: String, glyph: IconData) {
    byName[name] = glyph
  }

  /** The glyph named `name`: a registered one, else Bloom's set's (a tab's names). */
  fun named(name: String): IconData = byName[name] ?: Icons.named(name).first
}

/** `Icon("name")`: a glyph by name ([AppGlyphs]). */
@Composable
fun Icon(name: String, size: IconSize = IconSize.sm, foreground: Color? = null, modifier: Modifier = Modifier, label: String? = null) =
  Icon(AppGlyphs.named(name), size, foreground, modifier, label)

/** The agent's likeness, painted (see [agentAvatar]). */
@Composable
fun AgentGlyph(size: Dp = 20.dp, modifier: Modifier = Modifier, color: Color = Color(0xFFDA62D8)) {
  Canvas(modifier.size(size)) {
    val w = this.size.width
    val c = Offset(w / 2f, w / 2f)
    val path = Path()
    val lobes = 6
    val steps = 96
    for (i in 0..steps) {
      val a = (i.toFloat() / steps) * 2f * PI.toFloat() - PI.toFloat() / 2f
      val r = w * (0.40f + 0.045f * cos(lobes * a))
      val x = c.x + r * cos(a)
      val y = c.y + r * sin(a)
      if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    path.close()
    drawPath(path, color)
    val eye = Size(w * 0.13f, w * 0.20f)
    val eyeY = c.y - w * 0.10f
    val dark = Color(0xFF1F1F1F)
    drawOval(dark, topLeft = Offset(c.x - w * 0.16f - eye.width / 2f, eyeY), size = eye)
    drawOval(dark, topLeft = Offset(c.x + w * 0.16f - eye.width / 2f, eyeY), size = eye)
  }
}
