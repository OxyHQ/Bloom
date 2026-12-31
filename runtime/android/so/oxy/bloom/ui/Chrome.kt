// The app's chrome on Compose (ADR 0004's native host): Bloom's floating top toolbar (`TopToolbar`'s
// `floating` presentation: its controls as glass islands over the page), its button groups, and
// the floating bottom bar (`BottomBar` over `TabBar`: the glass capsule of the tabs with the
// selected tab's pill, and the primary action beside it), with the geometry of Bloom's React
// Native components, so the two draw the same app. The content scrolls under all of it: the
// chrome publishes the room it covers ([LocalChromeInsets]) and the runtime's scrolls keep their
// ends clear of it, as Bloom's `Screen` pads a scroll under its floating top toolbar and bar.
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.stateDescription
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
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.animation.core.animateFloat
import androidx.compose.runtime.SideEffect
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
import kotlinx.coroutines.flow.collectLatest
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import so.oxy.bloom.glassmenu.render.GlassTokens
import androidx.compose.ui.layout.layout
import androidx.compose.ui.zIndex
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.text.drawText
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.unit.offset
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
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
  /**
   * What the top toolbar keeps below its band, in px, as of the call: a stacked title's height past the row and an accessory's row
   * ([topToolbarReserve]). The toolbar is measured before the content in the screen's pass and writes them as it is measured, and this
   * is read where the room is used (a layout block, a list's padding as it measures), never while composing, so the content's first row
   * rests clear of them in the frame it first appears in. Read it through [topPx]; [top] is the room known while composing.
   */
  val topReserve: (() -> Int)? = null,
) {
  /** The whole room at the foot in px: [bottom] and what the bottom toolbar [reserve]s. Call it from a layout or a draw block. */
  fun footPx(density: androidx.compose.ui.unit.Density): Int = with(density) { bottom.roundToPx() } + (reserve?.invoke() ?: 0)

  /** What the top toolbar reserves past [top], in px. Call it from a layout or a draw block. */
  fun topReservePx(): Int = topReserve?.invoke() ?: 0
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

/** `.bottomToolbar(…, { foot: … })`: the bar ends above the system's bottom bar (`inset`), or runs under it to the screen's foot and pads its own foot (`bleed`). */
enum class ChromeFoot { inset, bleed }

/** A screen bottom toolbar hides, stays at its resting edge, or rides the IME. */
enum class BottomToolbarKeyboard { hide, visible, follow }

/** `.titleLayout(…)`: the title's visual beside the label (`inline`) or above it (`stacked`, which top-aligns the row's sides). */
enum class TitleLayout { inline, stacked }

/** `.titleAppearance(…)`: the label as plain text or in a glass capsule (over the visual's foot when stacked and centred). */
enum class TitleAppearance { plain, capsule }

/**
 * The floating islands, a full-width navigation bar, or `content`: a bar that is the view's own (`TopToolbar(Header()).presentation(.content)`), with
 * no islands, no title and no capsule, the view across the whole row below the status bar (a drawer's logo, title and row of buttons). It takes the room
 * its content measures, over which the page's content scrolls (`.scrollEdge(.softToolbar)` fades it into the bar); its `scrollEdge` is `none`,
 * `soft` or `softToolbar` (a veil under it has no row to follow). `section`: a section's toolbar in the content where it is written ([SectionToolbar]).
 * `media`: the toolbar of a piece of media, drawn over it where it is written (a story's head over its picture, [MediaToolbar]).
 */
enum class TopToolbarPresentation { floating, bar, navigation, content, section, media }

/**
 * `TopToolbar(…).titleReveal(…)`: when the top toolbar's title shows. `always` and `auto` (a top toolbar with no
 * docking row keeps its title): from the start. `onDock`: as content goes under the row the screen's stack holds under the top toolbar,
 * with the top toolbar's opaque fill ([StackState.stuck]). `onScroll`: as the page scrolls under it.
 */
enum class TitleReveal { auto, always, onScroll, onDock }

/**
 * `TopToolbar(…).titleDisplay(…)`. `large`: the title (and its second line) is the screen's first row, under the bar, 32 on 38 in the
 * display face (iOS's large title, the old kit's `DialogLargeTitle`), and the bar's own title fades in as the large one scrolls under the bar
 * ([LargeTitle]). `inline`: the title in the bar.
 */
enum class TitleDisplay { large, inline }

/**
 * `TopToolbar(…).tone(…)`. `onImage`: the toolbar floats over a picture (a video's page whose player runs under it, a reel), the original
 * kit's `PageHeader tone="onImage"`. While a video of its screen is under its row ([ChromeStack.media] covers the line of its foot) its
 * controls keep their glass and the theme's ink (there is no clear material, ADR 0015), the edge effect is gone and a `.titleReveal(.onScroll)`
 * title is not there; once no video is under it they come back, over 200 ms. The DOM's is the same (`toolbar-media.ts`).
 */
enum class TopToolbarTone { default, onImage }


/**
 * `.scrollEdge(…)`: the floating top toolbar's scrim over the content scrolled under it, the page's
 * colour solid over the status bar and fading across the top toolbar's row (Bloom's `EdgeScrim`), and no further: the effect is
 * the band from the window's top to the row's foot, its ramp the last `min(48, band)` of it.
 * `auto` fades it in over the first 72 of scroll, `always` keeps it, `none` draws none.
 *
 * `soft` is Apple's soft scroll edge, in the safe areas of both edges: no veil, no colour and no band, the content itself
 * goes to transparent at the window's top and bottom, over the status bar and cutout above and the gesture bar below, and
 * is whole from [SOFT_EDGE_EXTENSION] past each inset, so the page shows through and the toolbars and the composer, which have
 * their own glass, sit over whole content. The profile is a smoothstep (no slope where it starts and where it ends). `softToolbar`
 * is the same curve over the [SOFT_EDGE_TOOLBAR] above the top toolbar's foot instead (the first version).
 */
enum class ScrollEdge { auto, always, none, soft, softToolbar }

/** How far past each safe-area inset the soft edge keeps fading (the fade is the inset plus this: about 100 dp on a Pixel's cutout). */
val SOFT_EDGE_EXTENSION = 40.dp

/** The length of `softToolbar`'s fade above the top toolbar's foot. */
val SOFT_EDGE_TOOLBAR = 56.dp

/** Set by the screen's chrome for a `content` top toolbar to tell the room it measured (the screen starts its content's rows below it). */
internal val LocalTopToolbarContentHeight = staticCompositionLocalOf<androidx.compose.runtime.MutableState<Dp>?> { null }

/**
 * Set by the screen's chrome for a top toolbar with an accessory (`.accessory { … }`) to tell the room the accessory measured below the bar's band (its
 * height and the inset under it): the screen starts its content's rows that much lower.
 */
internal val LocalTopToolbarAccessoryHeight = staticCompositionLocalOf<androidx.compose.runtime.MutableIntState?> { null }

/**
 * Set by the screen's chrome for a top toolbar with a stacked title (`.titleLayout(.stacked)`: a portrait over the name, hanging below the
 * row) to tell the height the title measures, in px, written as it is measured: the content keeps clear of what it measures past the row
 * ([topToolbarReserve], [ChromeInsets.topReserve]), in the same pass, as the web's toolbar foot does, never behind it.
 */
internal val LocalTopToolbarTitleHeight = staticCompositionLocalOf<androidx.compose.runtime.MutableIntState?> { null }

/** The placement of the screen's top toolbar, for a top toolbar that has no `.scrollEdge` of its own to choose its default by. */
internal val LocalTopToolbarPlacement = staticCompositionLocalOf { ChromePlacement.inset }

/** Set by the top toolbar to its edge when that is `soft` or `softToolbar`: the screen's chrome fades the content ([softEdges]). */
internal val LocalSoftEdge = staticCompositionLocalOf<androidx.compose.runtime.MutableState<ScrollEdge?>?> { null }

private const val EDGE_STEPS = 16
private fun readingFoot(inset: Dp) = inset + SOFT_EDGE_EXTENSION

// A standalone bar lives outside the screen, so paint the inverse of the
// panel's alpha mask over the page. Cache the brush until size or insets change.
private fun Modifier.readingFoot(color: Color, inset: Dp) = drawWithCache {
  val length = minOf(size.height, readingFoot(inset).toPx())
  if (length <= 0f) return@drawWithCache onDrawBehind {}
  val brush = androidx.compose.ui.graphics.Brush.verticalGradient(
    colors = List(EDGE_STEPS + 1) { i -> color.copy(alpha = color.alpha * smoothstep(i.toFloat() / EDGE_STEPS)) },
    startY = size.height - length, endY = size.height,
  )
  onDrawBehind { drawRect(brush) }
}

// The soft edge profile is `smoothstep` of SuggestionStackMotion.kt (the same curve, clamped to 0..1).

/**
 * The content taken to transparent at the top ([topFrom] to [topTo]: clear above `from`, whole below `to`) and at the bottom
 * ([bottomLength] up from [bottomHold] above the window's foot, all clear below that), on a smoothstep sampled at 17 stops, so that neither end has a slope: what the
 * page's own colour shows through, with no band of another colour (Apple's soft scroll edge). A null edge is left alone.
 */
internal fun Modifier.softEdges(topFrom: Dp?, topTo: Dp?, bottomLength: Dp?, bottomHold: Dp = 0.dp): Modifier =
  if (topTo == null && bottomLength == null) this
  else graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }.drawWithCache {
    // Geometry changes with the insets or the window, not when content scrolls.
    // Cache only the mask. The live content must be redrawn on every frame.
    val h = size.height
    if (h < 1f) return@drawWithCache onDrawWithContent { drawContent() }
    val stops = ArrayList<Pair<Float, Color>>(34)
    val steps = EDGE_STEPS
    if (topTo != null) {
      val from = (topFrom ?: 0.dp).toPx().coerceIn(0f, h - 1f)
      val to = topTo.toPx().coerceIn(from + 1f, h)
      for (i in 0..steps) stops.add(((from + (to - from) * i / steps) / h) to Color.Black.copy(alpha = smoothstep(i.toFloat() / steps)))
    } else stops.add(0f to Color.Black)
    if (bottomLength != null) {
      // Whole above `h - hold - length`, clear from `h - hold` down (the hold is the bar's room the fade does not need: all of it clear).
      val hold = bottomHold.toPx().coerceIn(0f, h - 1f)
      val length = bottomLength.toPx().coerceIn(1f, h - hold)
      val last = stops.last().first
      for (i in 0..steps) {
        val at = ((h - hold - length) + length * i / steps) / h
        stops.add(maxOf(at, last) to Color.Black.copy(alpha = 1f - smoothstep(i.toFloat() / steps)))
      }
    } else stops.add(1f to Color.Black)
    val mask = androidx.compose.ui.graphics.Brush.verticalGradient(colorStops = stops.toTypedArray(), startY = 0f, endY = h)
    onDrawWithContent {
      drawContent()
      drawRect(brush = mask, blendMode = androidx.compose.ui.graphics.BlendMode.DstIn)
    }
  }

/**
 * The large title as the screen's first row (`.titleDisplay(.large)`): what the screen's speaking scroll ([ScrollView], [VirtualList]) draws
 * before its content, when its top toolbar gave one. Nothing for any other scroll.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun LargeTitleRow(speaking: Boolean) {
  if (!speaking) return
  LocalChromeStack.current?.largeTitle?.invoke()
}

/** A top toolbar's title, a heading for TalkBack while [on] holds (`TopToolbar`'s `headingLevel`). */
private fun Modifier.titleHeading(on: Boolean): Modifier = if (on) semantics { heading() } else this

/**
 * The large title (the DOM's `.bl-top-toolbar-large`): 20 in from the sides and the bar, 4 above what follows; the title 32 on 38, bold, in the
 * display face, -0.5 tracking, the screen's heading (unless [titleHeading] is false); its second line 16 on 22 in the muted ink, 4 under it.
 */
@Composable @androidx.compose.ui.UiComposable
private fun LargeTitle(title: String, subtitle: String?, scroll: ChromeStack, titleHeading: Boolean = true) {
  Column(
    Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 4.dp),
    verticalArrangement = Arrangement.spacedBy(4.dp),
  ) {
    BasicText(
      title,
      style = androidx.compose.ui.text.TextStyle(
        color = Colors.foreground, fontFamily = BloomFonts.display(), fontSize = 32.sp, lineHeight = 38.sp,
        fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp,
      ),
      modifier = Modifier.titleHeading(titleHeading).onSizeChanged { scroll.largeTitleHeight = it.height.toFloat() },
    )
    if (!subtitle.isNullOrEmpty()) {
      BasicText(
        subtitle,
        style = androidx.compose.ui.text.TextStyle(color = Colors.muted, fontFamily = BloomFonts.display(), fontSize = 16.sp, lineHeight = 22.sp),
      )
    }
  }
}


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
  /**
   * The bare bar (`.tabBarStyle(.bare)`), measured against ChatGPT's on a 420 dpi screen (1080 px wide, 2.625 px per dp): the plate behind the tab in
   * front is 201 x 131 px (76.5 x 50 dp), the tabs' centres 311 px apart (118.5 dp), the plate's foot 127.5 px above the window's foot with the
   * gesture area at 24 dp (so 24.6 dp above the bar's gap), and what sits over the bar (the composer) clears the plate by 30.5 px (11.6 dp).
   * `bareCellWidth` is a tab's width, `bareHighlightWidth` and `bareHighlightHeight` the plate's (its height is the rail's), `bareBottomGap` the
   * room under the rail past [barBottomGap], `bareContentGap` the room the content keeps above the plate, `bareIcon` the glyph (its visible shape
   * is 61 px across in ChatGPT's inactive tab) and `bareBadgeRing` the cut round a tab's badge ([badgeFrame]) that keeps the glyph from touching it.
   */
  val bareCellWidth = 118.5.dp
  val bareRailHeight = 50.dp
  val bareHighlightWidth = 76.5.dp
  val bareHighlightHeight = 50.dp
  val bareBottomGap = 24.6.dp
  val bareContentGap = 11.6.dp
  val bareIcon = 24.dp
  val bareBadgeRing = 1.5.dp
  val maxItem = 88.dp
  /** The folded glass capsule (the page scrolled down): 44 high, 68 narrower, each tab's pill 35 high. */
  val foldedBarHeight = 44.dp
  val foldedRailHeight: Dp
    @Composable get() = if (adaptiveTouch) touchTarget else foldedBarHeight
  val foldNarrower = 68.dp
  val foldedHighlight = 35.dp
  /** `ICON_SIZE` and `LABEL_FONT_SIZE`, `LABEL_HEIGHT`, `ITEM_GAP`. */
  val tabIcon = 21.dp
  const val tabLabel = 9.5f
  val labelHeight = 13.dp
  val itemGap = 2.dp
  /** The glass bar's inset from the window's sides: 12, the DOM's (`nodes.css`' glass `.bl-bottom-bar`, `BottomBar`'s `horizontalInset`). It was 8 here,
   * so Android's capsule was 8 wider than the web's and its FAB 4 nearer the edge. */
  val barInset = 12.dp
  /** The bare bar's: 8, the DOM's navigation bar (`.bl-navigation-tabs > .bl-bottom-bar`). */
  val bareBarInset = 8.dp
  /** The bar's maximum width (`BottomBar`'s `maxWidth`). */
  val barMaxWidth = 560.dp
  /** The action's distance from the bar. */
  val actionGap = 10.dp
  /** A bottom bar's accessory (`.accessory`, a mini player): at least 52 high on its own glass capsule, 8 above the tabs (the DOM's `.bl-bottom-accessory`). */
  val accessoryHeight = 52.dp
  val accessoryGap = 8.dp
  /** The glyph of the search beside the tabs (`.onSearch`, the DOM's `.bl-bottom-search-button`). */
  val searchIcon = 22.dp
  /** `EDGE_GAP`: the least room under the bar where the window has no inset. */
  val edgeGap = 16.dp
  /** Reserve the full Android target in layout, including within a group of neighbouring buttons. */
  val touchTarget = 48.dp
  val control: Dp
    @Composable get() = if (adaptiveTouch) touchTarget else buttonRung(ButtonSize.regular).first
  /** The top toolbar's row: below the status bar, and in from the sides. */
  val topToolbarTop = 6.dp
  /** A pushed screen's top toolbar sits this much lower than a tab page's (React Native's stack top toolbar on
   * the 8a: Profile's and Explore's controls 16 px below Home's). */
  val pushedLift = 6.dp
  fun topToolbarInset(pushed: Boolean) = topToolbarTop + if (pushed) pushedLift else 0.dp
  /** A pushed screen's band also ends this much further below its controls: React Native's stack
   * top toolbar ends 68 below the status bar on the 8a (lift 6 + band 58 + 4), where a sticky row docks. */
  val pushedFoot = 4.dp
  val topToolbarStart = 12.dp
  val topToolbarEnd: Dp
    @Composable get() = if (adaptiveTouch) topToolbarStart else 20.dp
  /** Between the top toolbar's islands. */
  val topToolbarGap = 8.dp
  /** A start-aligned title's inset after the leading controls' gap (`TITLE_PADDING`). */
  val titleInset = 4.dp
  /** What the top toolbar covers below the status bar: its row and the room under it. */
  val topToolbarBand: Dp
    @Composable get() = topToolbarTop + control + topToolbarGap
}

/** A tab of the bar: its title, its glyph and its selected glyph, or a view in the glyph's place. */
class BarItem(
  val title: String,
  val icon: IconData?,
  val activeIcon: IconData?,
  val glyph: (@Composable (selected: Boolean) -> Unit)? = null,
  /** `Tab(...).badge(...)`: a dot or a count on the glyph, announced as new activity. */
  val badge: TabBadge? = null,
)

enum class BottomBarStyle { glass, bare }

/** The bar's room above the window's bottom edge: the gesture area, never less than the edge gap. */
@Composable @androidx.compose.ui.UiComposable
fun barBottomGap(): Dp {
  val inset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
  return max(inset, ChromeMetrics.edgeGap)
}

/** What the bar covers above the window's bottom edge (its gap and its height), and with the bare bar the room its plate keeps from the content over it. */
@Composable @androidx.compose.ui.UiComposable
fun barFootprint(appearance: BottomBarStyle = BottomBarStyle.glass): Dp =
  if (appearance == BottomBarStyle.bare) {
    barBottomGap() + ChromeMetrics.bareBottomGap + ChromeMetrics.bareRailHeight + ChromeMetrics.bareContentGap
  } else barBottomGap() + ChromeMetrics.barHeight

/**
 * The tab bar's fold (the toolbar contract §3, the DOM's `foldOnScroll` in `bottom-bar.ts`): down past the first 24 of the page it folds, up it
 * opens, and at the page's top it is always open; a run under 3 in one direction is not a change of direction. It is a nested-scroll connection
 * on the tab pages, so every vertical scroll of the page in front (its list, a scroll view, a fling) counts, as the DOM reads the document's
 * scroll and a bounded host's main scroller.
 */
@Stable
class BarFold(private val density: Float) : androidx.compose.ui.input.nestedscroll.NestedScrollConnection {
  var folded by mutableStateOf(false)
    private set

  /** How far down the page is, as its scrolls told it (never above its top). */
  private var y = 0f

  /** What the page moved in its current direction since it last turned. */
  private var run = 0f

  /** Open, at the page's top (a tab chosen, a page pulled past its top). */
  fun open() {
    y = 0f
    run = 0f
    folded = false
  }

  override fun onPostScroll(
    consumed: Offset,
    available: Offset,
    source: androidx.compose.ui.input.nestedscroll.NestedScrollSource,
  ): Offset {
    val step = -consumed.y
    if (step == 0f) {
      // Pulled down with nothing left to scroll: the page is at its top.
      if (available.y > 0f) open()
      return Offset.Zero
    }
    y = (y + step).coerceAtLeast(0f)
    run = if (run == 0f || (run > 0f) == (step > 0f)) run + step else step
    when {
      y < TOP_ZONE * density -> {
        run = 0f
        folded = false
      }
      run > DIRECTION_THRESHOLD * density -> folded = true
      run < -DIRECTION_THRESHOLD * density -> folded = false
    }
    return Offset.Zero
  }

  companion object {
    /** The page's first 24 dp: above them the bar is always open (`TOP_ZONE`). */
    const val TOP_ZONE = 24f

    /** A run of 3 dp is a deliberate change of direction (`DIRECTION_THRESHOLD`). */
    const val DIRECTION_THRESHOLD = 3f

    /** The fold's motion: 250 ms on the bar's curve (`cubic-bezier(0.2, 0.8, 0.2, 1)`). */
    val MOTION = tween<Float>(250, easing = androidx.compose.animation.core.CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f))
  }
}

/**
 * The app's one bottom toolbar (the toolbar contract §10): one glass island and one companion button beside it, built once and morphed
 * between the modes the screen in front asks for ([mode]), never mounted again.
 *
 * - `.tabs` and `.overlay`: the tabs in the island (the window's lens: the content shows through it as it scrolls under), the selected tab on
 *   a pill 4 in from its walls that slides to a new tab, each tab its glyph (the selected one's filled form, in the accent colour) over its
 *   label; the companion is the app's view ([action]: `NavigationStack(action:)`, Bloom's [FAB], the same one `BottomBar(…).action(…)`
 *   holds), else its search ([onSearch], the one Button, round, on the glass). The island takes the window's width less the gutter on each
 *   side, up to 560, the tabs `88` each at most; a tab's press selects it, with the bar's haptic tick. [folded] ([BarFold], the page
 *   scrolled down): the island folds to its glyphs, 44 high and 68 narrower, standing on its foot, its labels gone, and the companion steps
 *   aside (it fades, shrinks to 0.85 and gives back its room and the gap), as the DOM's bar does; the bare bar does not fold.
 * - `.search`: a search field ([SearchFace]), focused; the companion is its close ([onCloseSearch]).
 * - `.reply`: the reply composer ([ReplyFace]): a 48 pill 8 in from the window's sides, 22 above the gesture area; focused it rides 12 above
 *   the keyboard; with words Send comes in the companion slot and the pill gives it its room; more lines grow it upward to four, its corners
 *   at 24.
 * - `.hidden`: it slides down below the window's foot and its content fades, on the same motion.
 *
 * Between two modes the island's width, height and corners move together and its faces crossfade in the same cell (out over 120 ms, in
 * over 180 after 70), on the bar's motion (250 ms on `cubic-bezier(0.2, 0.8, 0.2, 1)`), at once under reduced motion. Its first frames
 * take the mode they find at once, unseen: a screen composed with it (a tab's page, composed as the pager lays out) says its mode a frame
 * later, and the toolbar opens in it, never morphing from the tabs. [accessory] (a mini player) docks above the island in every mode but
 * `.hidden`, on its own glass capsule; the view the app shows from anywhere ([ShellAccessories], a call minimised) takes its place while it
 * is up. [inset] is written its live room ([LocalBottomToolbarInset]); [liveMode] (the stack's) gives the
 * room the toolbar will rest at before its first frames have drawn it. [windowFoot]: it stands on the window's foot (the stack's), and a
 * focused field rides the keyboard; a bar the app places itself (`BottomBar`) stands where it is placed.
 */
@Composable @androidx.compose.ui.UiComposable
fun FloatingBottomBar(
  items: List<BarItem>,
  selected: Int,
  onSelect: (Int) -> Unit,
  action: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  appearance: BottomBarStyle = BottomBarStyle.glass,
  folded: Boolean = false,
  // Where the pages under the bar are while a finger moves them (the tab in front plus how far the next one has come): the plate follows it.
  tracking: (() -> Float?)? = null,
  mode: BottomToolbarMode = BottomToolbarMode__tabs,
  onSearch: (() -> Unit)? = null,
  searchLabel: String = so.oxy.bloom.std.BloomWords.search,
  accessory: (@Composable () -> Unit)? = null,
  inset: BottomToolbarInset? = null,
  liveMode: (() -> BottomToolbarMode)? = null,
  windowFoot: Boolean = true,
  insetByToolbar: Boolean = false,
  onCloseSearch: (() -> Unit)? = null,
) {
  val m = ChromeMetrics
  val t = BottomToolbarMetrics
  // The view the app shows from anywhere (`BottomAccessory.show`), in place of the bar's own while it is up.
  @Suppress("NAME_SHADOWING")
  val accessory = ShellAccessories.front?.view ?: accessory
  val bare = appearance == BottomBarStyle.bare
  val density = LocalDensity.current
  val instant = Environment.accessibilityReduceMotion
  val outerVisible = LocalLayerVisible.current
  // Composed as it is laid out, after the stack's screens (a tab's page is composed as the pager lays it out): the mode it reads is the one
  // the screen in front told in this frame, so it opens in it, never morphing from the tabs.
  BoxWithConstraints(modifier.fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
    @Suppress("NAME_SHADOWING")
    val mode = liveMode?.invoke() ?: mode
    val kind = mode.kind
    val hidden = kind == BottomToolbarKind.hidden
    // The face drawn: the mode's, or, while the toolbar hides, the one it leaves with; and each face's latest mode, for its leaving content.
    val shownFace = remember { arrayOf(kind.face() ?: IslandFace.tabs) }
    val composer = kind == BottomToolbarKind.reply && items.isNotEmpty()
    kind.face()?.let { shownFace[0] = if (composer) IslandFace.tabs else it }
    val face = shownFace[0]
    val modes = remember { HashMap<IslandFace, BottomToolbarMode>() }
    if (!hidden) modes[if (composer) IslandFace.reply else face] = mode
    val focused = remember { mutableStateOf(false) }
    LaunchedEffect(face, composer) { if (face == IslandFace.tabs && !composer) focused.value = false }
    val wordsPx = remember { androidx.compose.runtime.mutableIntStateOf(0) }
    val accessoryPx = remember { androidx.compose.runtime.mutableIntStateOf(0) }
    // An accessory gone (the shell's hidden, none of the bar's own) takes its room with it: the toolbar's inset is the island's again.
    LaunchedEffect(accessory == null) { if (accessory == null) accessoryPx.intValue = 0 }
    val motion = BottomToolbarMotionSpec
    val dpSpec: androidx.compose.animation.core.AnimationSpec<Dp> = if (instant) androidx.compose.animation.core.snap() else tween(motion.durationMillis, easing = motion.easing)
    val floatSpec: androidx.compose.animation.core.AnimationSpec<Float> = if (instant) androidx.compose.animation.core.snap() else BarFold.MOTION
    // `.docked` never folds while its screen is in front: the page is the room above the resting bar.
    val away = islandFolded(folded, bare, face, kind)
    // An embedded accessory remains reachable while its navigation is folded.
    val keepsAccessory = mode.collapseToAccessory && accessory != null
    val fold by androidx.compose.animation.core.animateFloatAsState(if (away) 1f else 0f, floatSpec, label = "bar fold")
    val hide = androidx.compose.animation.core.animateFloatAsState(if (hidden) 1f else 0f, floatSpec, label = "bar hide")
    // The faces' crossfade on the bar's motion: the one leaving out over 120 ms, the one coming in over 180 after 70.
    val faces = androidx.compose.animation.core.updateTransition(face, label = "bottom toolbar face")
    val tabsAlpha by faces.animateFloat({ islandFade(IslandFace.tabs, instant) }, label = "tabs face") { if (it == IslandFace.tabs) 1f else 0f }
    val searchAlpha by faces.animateFloat({ islandFade(IslandFace.search, instant) }, label = "search face") { if (it == IslandFace.search) 1f else 0f }
    val replyAlpha by faces.animateFloat({ islandFade(IslandFace.reply, instant) }, label = "reply face") { if (it == IslandFace.reply) 1f else 0f }
    // The companion of the tabs: the app's action, else its search.
    val tabsCompanion: (@Composable () -> Unit)? = action ?: onSearch?.let { search ->
      {
        Button(
          content = { GlyphOf(Icons.named("search").first, m.searchIcon, currentForeground) },
          onPress = search,
          style = ButtonStyle.glass,
          tint = Tone.neutral,
          label = searchLabel,
          iconOnly = true,
          shape = ButtonShape.circle,
          modifier = Modifier.size(m.barHeight),
        )
      }
    }
    val wordsHeight = with(density) { wordsPx.intValue.toDp() }
    val composerHeight = androidx.compose.animation.core.animateDpAsState(
      if (composer) pillHeight(wordsHeight.value).dp + m.accessoryGap else 0.dp, dpSpec, label = "reply room",
    )
    // The send button follows the same editor even while the panel is
    // publishing its reply. Dispose the buffer with the outgoing face.
    val reply = modes[IslandFace.reply]
    val showComposer = items.isNotEmpty() && (composer || composerHeight.value > 0.dp)
    val showReply = face == IslandFace.reply || replyAlpha > 0f
    val replyField = if (reply != null && (showComposer || showReply)) rememberToolbarField(reply) else null
    val send = (face == IslandFace.reply || composer) && reply != null && replyField != null &&
      replyParts(focused.value, replyField.text.isNotEmpty(), reply.picture != null, reply.actions.isNotEmpty(), reply.expand != null, reply.submit != null).send
    val navigation = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    // The tabs' face with no tab and no companion (a stack with no tabs) draws nothing and covers nothing.
    val noTabs = items.isEmpty() && tabsCompanion == null
    val tabsFoot = when {
      noTabs -> 0.dp
      !windowFoot -> if (bare) m.bareBottomGap else 0.dp
      else -> barBottomGap() + if (bare) m.bareBottomGap else 0.dp
    }
    val restFoot = if (face == IslandFace.tabs) tabsFoot else if (windowFoot) navigation + t.PILL_LIFT.dp else 0.dp
    // Its glass is the window's: gone once it has slid away.
    val visible = remember(outerVisible) { { outerVisible() && hide.value < 1f } }
    val row = min(maxWidth, m.barMaxWidth)
    val maxItem = if (bare) m.bareCellWidth else m.maxItem
    val railHeight = if (bare) m.bareRailHeight else m.barHeight
    // Every panel owns its scroll edge. Only tabs inside a floating control
    // row already have that row's horizontal padding.
    val embedded = LocalPanelBarFold.current != null
    val tabsInset = if (insetByToolbar) 0.dp else if (bare) m.bareBarInset else m.barInset
    val tabsRoom = if (tabsCompanion != null) m.barHeight + m.actionGap else 0.dp
    val navWidth = min(row - tabsInset * 2 - tabsRoom, maxItem * items.size + m.rowPad * 2)
    val companionTarget = companionRoom(face, send, (if (away) 0.dp else tabsRoom).value).dp
    val pill = pillWidth(row.value, companionTarget.value).dp
    // Keep composable reads out of face-specific branches. All modes share the
    // same animation state and the same live inset for the lifetime of this bar.
    val foldedHeight = m.foldedRailHeight
    val heightTarget = when (face) {
      IslandFace.tabs -> when {
        items.isEmpty() -> if (tabsCompanion != null) m.barHeight else 0.dp
        away && keepsAccessory -> 0.dp
        away -> foldedHeight
        else -> railHeight
      }
      IslandFace.search -> t.PILL.dp
      IslandFace.reply -> pillHeight(wordsHeight.value).dp
    }
    // Folding can hide the labels, but must keep a full touch target for each remaining tab.
    val foldRoom = if (adaptiveTouch) (navWidth - m.touchTarget * items.size - m.rowPad * 2).coerceAtLeast(0.dp) else m.foldNarrower
    val widthTarget = if (face == IslandFace.tabs) navWidth - (if (away) min(m.foldNarrower, foldRoom) else 0.dp) else pill
    val cornerTarget = if (face == IslandFace.reply) pillCorner(heightTarget.value).dp else heightTarget / 2
    val islandWidth by androidx.compose.animation.core.animateDpAsState(widthTarget, dpSpec, label = "island width")
    val islandHeight = androidx.compose.animation.core.animateDpAsState(heightTarget, dpSpec, label = "island height")
    val corner by androidx.compose.animation.core.animateDpAsState(cornerTarget, dpSpec, label = "island corner")
    val companion by androidx.compose.animation.core.animateDpAsState(companionTarget, dpSpec, label = "companion room")
    val sides by androidx.compose.animation.core.animateDpAsState(if (face == IslandFace.tabs) tabsInset else t.PILL_INSET.dp, dpSpec, label = "toolbar sides")
    val foot = androidx.compose.animation.core.animateDpAsState(restFoot, dpSpec, label = "toolbar foot")
    // The live inset: what the toolbar covers above the window's foot as drawn (its keyboard ride aside: a focused field floats over the
    // page), and before its first frames the room it will rest at for the mode the stack has now.
    val contentGapState = androidx.compose.runtime.rememberUpdatedState(if (bare && face == IslandFace.tabs) m.bareContentGap else 0.dp)
    if (inset != null) {
      val drawn = remember(inset) {
        val reading: androidx.compose.ui.unit.Density.() -> Int = {
          toolbarInset(foot.value.toPx(), (islandHeight.value + contentGapState.value + composerHeight.value).toPx(), accessoryPx.intValue.toFloat(), hide.value).roundToInt()
        }
        reading
      }
      androidx.compose.runtime.DisposableEffect(inset, drawn) {
        inset.drawn = drawn
        onDispose { if (inset.drawn === drawn) inset.drawn = null }
      }
    }
    val ime = WindowInsets.ime
    val rides = windowFoot && (face != IslandFace.tabs || composer) && focused.value
    val keyboardGapPx = with(density) { t.KEYBOARD_GAP.dp.roundToPx() }
    val fade = !embedded && !bare && kind != BottomToolbarKind.docked && !hidden && (!noTabs || face != IslandFace.tabs)
    // The island is outside the pages. Its controls and the reading gradient follow the route in front.
    val theme = if (embedded) null else LocalBottomToolbarHost.current.frontRequest()?.theme
    val backing = theme?.surface ?: Colors.surfaceFill
    CompositionLocalProvider(
      LocalLayerVisible provides visible,
      LocalPalette provides (theme?.palette ?: BloomTheme.palette),
      LocalDark provides (theme?.dark ?: LocalDark.current),
      LocalThemeColors provides (theme?.colors ?: LocalThemeColors.current),
      LocalBacking provides (theme?.surface ?: LocalBacking.current),
    ) {
      FloatingRegion {
        Column(
          Modifier
            .then(if (fade) Modifier.readingFoot(backing, if (windowFoot) navigation else 0.dp) else Modifier)
            // Its foot above the window's (the keyboard's, while a focused field rides it), and how far it has slid away as it hides: read
            // as it is laid out, so the keyboard rising moves it with nothing composed again.
            .layout { measurable, constraints ->
              val placeable = measurable.measure(constraints.copy(minHeight = 0))
              val rest = foot.value.roundToPx()
              val footPx = if (rides) maxOf(rest, ime.getBottom(this) + keyboardGapPx) else rest
              val slide = hiddenSlide(footPx.toFloat(), placeable.height.toFloat(), 0f, hide.value).roundToInt()
              layout(placeable.width, placeable.height + footPx) { placeable.place(0, slide) }
            }
            .graphicsLayer { alpha = 1f - hide.value }
            .then(if (hidden) Modifier.clearAndSetSemantics {} else Modifier),
          verticalArrangement = Arrangement.Bottom,
          horizontalAlignment = Alignment.CenterHorizontally,
        ) {
          if (accessory != null) {
            Row(
              Modifier
                .width(row)
                .padding(horizontal = tabsInset)
                .onSizeChanged { accessoryPx.intValue = it.height }
                .padding(bottom = if (keepsAccessory) m.accessoryGap * (1f - fold) else m.accessoryGap)
                .heightIn(min = m.accessoryHeight)
                .bloomGlass(GlassValue.regular)
                .padding(horizontal = 8.dp, vertical = 4.dp),
              verticalAlignment = Alignment.CenterVertically,
            ) { accessory() }
          }
          if (showComposer && reply != null && replyField != null) {
            val room = composerHeight.value
            val full = pillHeight(wordsHeight.value).dp + m.accessoryGap
            Row(
              Modifier.width(row).height(room).clipToBounds().padding(horizontal = m.barInset)
                .padding(bottom = m.accessoryGap)
                .graphicsLayer { alpha = (room / full).coerceIn(0f, 1f) }
                .then(if (composer) Modifier else Modifier.clearAndSetSemantics {}),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(t.COMPANION_GAP.dp),
            ) {
              Box(Modifier.weight(1f).fillMaxHeight().bloomGlass(GlassValue.regular, t.MULTILINE_CORNER.dp)) {
                ReplyFace(reply, replyField, focused, { px -> if (wordsPx.intValue != px) wordsPx.intValue = px })
              }
              if (send) IslandSend(reply, replyField)
            }
          }
          Row(
            Modifier.width(row).padding(horizontal = sides).height(islandHeight.value)
              .then(if (keepsAccessory) Modifier.clipToBounds().graphicsLayer { alpha = 1f - fold } else Modifier)
              .then(if (keepsAccessory && away) Modifier.clearAndSetSemantics {} else Modifier),
            horizontalArrangement = Arrangement.Center,
            // The island and the companion stand on the toolbar's foot: folded, the island keeps its foot and gives up its top.
            verticalAlignment = Alignment.Bottom,
          ) {
            // The island: one glass surface whose width, height and corners move between the modes; its faces are layers of one cell, each
            // at its own mode's size, the island clipping what it has outgrown.
            val glassed = !(bare && face == IslandFace.tabs)
            val round = min(corner, islandHeight.value / 2)
            if (items.isNotEmpty() || face != IslandFace.tabs) {
              Box(
                Modifier
                  .size(islandWidth, islandHeight.value)
                  .then(if (glassed) Modifier.bloomGlass(GlassValue.regular, round) else Modifier)
                  .clip(RoundedCornerShape(round)),
                contentAlignment = Alignment.Center,
              ) {
                // The faces fade as the toolbar hides too: drawn by the window's lens, the island's content takes no opacity from above it.
                if (items.isNotEmpty() && (face == IslandFace.tabs || tabsAlpha > 0f)) {
                  Box(Modifier.wrapContentSize(unbounded = true).graphicsLayer { alpha = tabsAlpha * (1f - hide.value) }) {
                    TabCapsule(items, selected, onSelect, Modifier.width(navWidth - m.foldNarrower * fold), appearance, fold, tracking, glass = false)
                  }
                }
                val search = modes[IslandFace.search]
                if (search != null && (face == IslandFace.search || searchAlpha > 0f)) {
                  Box(Modifier.requiredSize(pill, t.PILL.dp).graphicsLayer { alpha = searchAlpha * (1f - hide.value) }) {
                    SearchFace(search, focused)
                  }
                }
                if (showReply && reply != null && replyField != null) {
                  Box(Modifier.requiredSize(pill, heightTarget).graphicsLayer { alpha = replyAlpha * (1f - hide.value) }) {
                    ReplyFace(reply, replyField, focused, { px -> if (wordsPx.intValue != px) wordsPx.intValue = px })
                  }
                }
              }
            }
            // The companion slot: the room the island gives it (its button and the gap, growing and shrinking with it), each face's button
            // a layer of it, standing on the foot beside the tabs and centred on a reply's pill as it grows.
            val companionAlign = if (face == IslandFace.reply) Alignment.CenterVertically else Alignment.Bottom
            Box(
              Modifier
                .align(companionAlign)
                .layout { measurable, constraints ->
                  val placeable = measurable.measure(androidx.compose.ui.unit.Constraints())
                  val room = companion.roundToPx()
                  val gap = if (face == IslandFace.tabs) m.actionGap.roundToPx() else t.COMPANION_GAP.dp.roundToPx()
                  val h = minOf(placeable.height, constraints.maxHeight)
                  layout(room, h) { placeable.place(minOf(gap, room), h - placeable.height) }
                }
                .graphicsLayer {
                  val full = if (face == IslandFace.tabs) tabsRoom else (t.COMPANION + t.COMPANION_GAP).dp
                  val shown = if (full.value <= 0f) 0f else (companion / full).coerceIn(0f, 1f)
                  alpha = shown
                  val scale = 0.85f + 0.15f * shown
                  scaleX = scale
                  scaleY = scale
                },
            ) {
              // Folded, or given no room, the companion is out of reach and of the accessibility tree until it opens again.
              val gone = away || companionTarget.value <= 0f
              Box(if (gone) Modifier.clearAndSetSemantics {}.pointerInput(Unit) {
                awaitPointerEventScope {
                  while (true) awaitPointerEvent(androidx.compose.ui.input.pointer.PointerEventPass.Initial).changes.forEach { it.consume() }
                }
              } else Modifier) {
                if (tabsCompanion != null && (face == IslandFace.tabs || tabsAlpha > 0f)) {
                  Box(Modifier.graphicsLayer { alpha = tabsAlpha }) { tabsCompanion() }
                }
                if (face == IslandFace.search || searchAlpha > 0f) {
                  Box(Modifier.graphicsLayer { alpha = searchAlpha }) { IslandClose { onCloseSearch?.invoke() } }
                }
                if (reply != null && replyField != null && face == IslandFace.reply && (send || (replyAlpha > 0f && companion.value > 0f))) {
                  Box(Modifier.graphicsLayer { alpha = replyAlpha }) { IslandSend(reply, replyField) }
                }
              }
            }
          }
        }
      }
    }
  }
}

/** The bar's motion as a spec of any type: 250 ms on `cubic-bezier(0.2, 0.8, 0.2, 1)` (the fold's, the modes' morph). */
internal object BottomToolbarMotionSpec {
  val durationMillis = BottomToolbarMetrics.MOTION_MS
  val easing = androidx.compose.animation.core.CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f)
}

/** A face's opacity in a morph: the one coming in over 180 ms after 70, the one leaving out over 120 ([faceIn], [faceOut]); at once when [instant]. */
private fun androidx.compose.animation.core.Transition.Segment<IslandFace>.islandFade(
  of: IslandFace,
  instant: Boolean,
): androidx.compose.animation.core.FiniteAnimationSpec<Float> = when {
  instant -> androidx.compose.animation.core.snap()
  targetState == of -> tween(BottomToolbarMetrics.FADE_IN_MS, delayMillis = BottomToolbarMetrics.FADE_IN_DELAY_MS, easing = androidx.compose.animation.core.LinearEasing)
  else -> tween(BottomToolbarMetrics.FADE_OUT_MS, easing = androidx.compose.animation.core.LinearEasing)
}

@Composable @androidx.compose.ui.UiComposable
internal fun TabCapsule(
  items: List<BarItem>,
  selected: Int,
  onSelect: (Int) -> Unit,
  modifier: Modifier,
  appearance: BottomBarStyle,
  fold: Float = 0f,
  tracking: (() -> Float?)? = null,
  // Its own glass capsule; none where the toolbar's island is the glass it stands in (`FloatingBottomBar`).
  glass: Boolean = true,
) {
  val m = ChromeMetrics
  val tick = rememberSelectionTick()
  val choose by rememberUpdatedState(onSelect)
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val bare = appearance == BottomBarStyle.bare
  // Folded (`fold` 1): the capsule 62 to 44 high and each tab's pill 54 to 35, as the DOM's bar folds.
  val railHeight = if (bare) m.bareRailHeight else androidx.compose.ui.unit.lerp(m.barHeight, m.foldedRailHeight, fold)
  val touch = adaptiveTouch
  val labelSize = if (touch) 11.sp else m.tabLabel.sp
  val labelLine = if (touch) 15.sp else 13.sp
  // Reserve the scaled line box. At 115% text size a fixed 13 dp box clips the accents.
  val labelHeight = if (touch) with(LocalDensity.current) { labelLine.toDp() } else m.labelHeight
  val highlightHeight = if (bare) m.bareHighlightHeight else androidx.compose.ui.unit.lerp(m.barHeight - m.highlightInset * 2, m.foldedHighlight, fold)
  var drag by remember(items.size) { mutableStateOf<Float?>(null) }
  // The plate's place in tabs: on a finger dragging along the bar or on the pages moving under it (`tracking`), else gliding to the tab
  // chosen. Followed in an effect and read only where the plate is placed, so a swipe between pages moves the plate without composing
  // the bar again at each frame (it recomposed the capsule, its tabs and their labels 120 times a second).
  val slide = remember { androidx.compose.animation.core.Animatable(selected.coerceAtLeast(0).toFloat()) }
  val latestTracking = rememberUpdatedState(tracking)
  val latestSelected = rememberUpdatedState(selected)
  LaunchedEffect(items.size) {
    androidx.compose.runtime.snapshotFlow { (drag ?: latestTracking.value?.invoke()) to latestSelected.value.coerceAtLeast(0) }
      .collectLatest { (follow, chosen) ->
        if (follow != null) slide.snapTo(follow)
        else slide.animateTo(chosen.toFloat(), androidx.compose.animation.core.spring(dampingRatio = 0.82f, stiffness = 520f))
      }
  }
  val surface = if (bare || !glass) Modifier else Modifier.bloomGlass(GlassValue.regular)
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
    // The selected tab's pill: the soft wash of the text colour (`.wash`), as a chosen Button stands on in a group; the bare bar's plate is
    // the theme's muted fill (the DOM's `--muted`).
    if (selected >= 0 || drag != null) {
      val highlightWidth = if (bare) min(item, m.bareHighlightWidth) else item
      val fill = if (bare) Colors.mutedFill else Colors.wash
      Box(
        Modifier
          .offset {
            androidx.compose.ui.unit.IntOffset(
              (m.rowPad + item * slide.value + (item - highlightWidth) / 2).roundToPx(),
              ((railHeight - highlightHeight) / 2).roundToPx(),
            )
          }
          .width(highlightWidth)
          .height(highlightHeight)
          .clip(RoundedCornerShape(50))
          .background(fill),
      )
    }
    Row(Modifier.fillMaxSize().padding(horizontal = m.rowPad), verticalAlignment = Alignment.CenterVertically) {
      for ((index, tab) in items.withIndex()) {
        val on = index == (drag?.roundToInt() ?: selected)
        // Adaptive labels and their glyph use the palette's text accent over
        // the translucent plate. The fill accent can look disabled in dark mode.
        val tint = when {
          !on || bare -> Colors.foreground
          touch -> Colors.primaryText
          else -> Colors.primary
        }
        val iconSize = if (bare || touch) m.bareIcon else m.tabIcon
        // The tab is Bloom's Button (ADR 0015): plain, a pill, its glyph over its name; it draws no selected fill of its own: the bar's one
        // sliding pill under the tabs (above) is the selected paint, following a drag between them.
        Button(
          content = {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
              TabGlyphBox(tab.badge, iconSize) { cut ->
                val glyph = tab.glyph
                when {
                  glyph != null -> glyph(on)
                  else -> (if (on) tab.activeIcon ?: tab.icon else tab.icon)?.let { GlyphOf(it, iconSize, tint, cut) }
                }
              }
              if (!bare && fold < 1f) {
                androidx.compose.foundation.layout.Spacer(Modifier.height(m.itemGap * (1f - fold)))
                BasicText(
                  tab.title,
                  // Folded, the label closes to nothing and fades out sooner (its 150 ms in the fold's 250).
                  Modifier.height(labelHeight * (1f - fold)).graphicsLayer { alpha = (1f - fold * 250f / 150f).coerceIn(0f, 1f) },
                  style = Font.caption2.copy(
                    fontSize = labelSize,
                    lineHeight = labelLine,
                    fontWeight = FontWeight.SemiBold,
                    color = tint,
                    fontFamily = BloomFonts.sans(),
                  ),
                  maxLines = 1,
                  overflow = TextOverflow.Ellipsis,
                )
              }
            }
          },
          onPress = {
            tick()
            onSelect(index)
          },
          style = ButtonStyle.plain,
          tint = Tone.neutral,
          foreground = tint,
          height = railHeight,
          // The tab owns a whole equal-width cell. A second inset from
          // Button would clip labels such as "Biblioteca" unnecessarily.
          padding = 0.dp,
          modifier = Modifier
            .width(item)
            .semantics {
              // A badge says that something is new there: heard after the tab's name. (Not as a state description: that would
              // replace "selected", which a screen reader says of a tab.)
              contentDescription = tab.badge?.let { "${tab.title}, ${it.announcement()}" } ?: tab.title
              role = Role.Tab
              this.selected = index == selected
            },
        )
      }
    }
    val hovered = drag?.roundToInt()
    if (bare && hovered != null) {
      Box(Modifier.offset(x = m.rowPad + item * hovered).width(item).layout { measurable, constraints ->
        val chip = measurable.measure(constraints.copy(minWidth = 0, maxWidth = maxOf(constraints.maxWidth, 160.dp.roundToPx()), minHeight = 0))
        val w = constraints.fillWidth(chip.width)
        layout(w, 0) { chip.place((w - chip.width) / 2, -chip.height - 8.dp.roundToPx()) }
      }.clearAndSetSemantics {}) {
        BasicText(items[hovered].title, Modifier.background(Colors.foreground, RoundedCornerShape(50)).padding(horizontal = 10.dp, vertical = 5.dp),
          style = Font.caption2.copy(fontFamily = BloomFonts.sans(), color = Colors.background, fontSize = 13.sp, fontWeight = FontWeight.SemiBold),
          maxLines = 1, overflow = TextOverflow.Ellipsis)
      }
    }
  }
}

/** The tone of a tab's badge, by the role it speaks for. */
enum class TabBadgeTone { accent, success, warning, danger, info }

/** A mark on a tab that something new is there: a dot ([TabBadge.dot]) or a number ([TabBadge.count]), in a tone. */
class TabBadge(val count: Long = 0, val tone: TabBadgeTone = TabBadgeTone.accent) {
  /** The same badge in another tone. */
  fun tinted(tone: TabBadgeTone): TabBadge = TabBadge(count, tone)

  /** What a screen reader says of a tab that has it. */
  fun announcement(): String = if (count > 0) "${if (count > 99) "99+" else count.toString()} new" else "New activity"
}

/** `TabBadge.dot`: the standard library's static members are top-level here, named `Type__member` (as `Double__pi`). */
val TabBadge__dot: TabBadge get() = TabBadge()

/** `TabBadge.count(3)`. */
fun TabBadge__count(count: Long): TabBadge = TabBadge(count)

@Composable @androidx.compose.ui.UiComposable
private fun TabBadgeTone.color(): Color = when (this) {
  TabBadgeTone.accent -> Colors.primary
  TabBadgeTone.success -> Colors.success
  TabBadgeTone.warning -> Colors.warning
  TabBadgeTone.danger -> Colors.error
  TabBadgeTone.info -> Colors.info
}

/** Where a badge sits on its glyph and what it cuts out of it: the badge's box, in dp from the glyph's top left, and the ring left clear round it. */
internal class BadgeCut(val left: Dp, val top: Dp, val width: Dp, val height: Dp, val ring: Dp)

/**
 * A tab's glyph box ([size] square) with its [badge] at the glyph's top end ([badgeFrame]: a dot, or a number's pill growing toward the end), over
 * a cut in the glyph a ring wide ([ChromeMetrics.bareBadgeRing]) so that the badge never touches it. With no badge, the box alone. The box keeps
 * the glyph's own size in the tab's layout; the badge hangs from its corner into the tab's own room, drawn over the glyph: nothing between the
 * glyph and the tab clips it (the tab's Button clips nothing of its content). [glyph] is told where to leave the cut. (No layer and no custom
 * layout: either one made the tab's merged semantics lose "selected".)
 */
@Composable @androidx.compose.ui.UiComposable
private fun TabGlyphBox(badge: TabBadge?, size: Dp, glyph: @Composable (BadgeCut?) -> Unit) {
  if (badge == null) {
    Box(Modifier.size(size), contentAlignment = Alignment.Center) { glyph(null) }
    return
  }
  val frame = badgeFrame(size.value, badgeTextWidth(badge))
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val left = if (rtl) size.value - frame.right else frame.left
  val cut = BadgeCut(left.dp, frame.top.dp, frame.width.dp, frame.height.dp, ChromeMetrics.bareBadgeRing)
  Box(Modifier.size(size).destinationMark(badge), contentAlignment = Alignment.Center) { glyph(cut) }
}

/** A count's number as the badge draws it: 10/700 in the sans, on its 12 line. */
@Composable @androidx.compose.ui.UiComposable
private fun badgeNumberStyle(color: Color): androidx.compose.ui.text.TextStyle =
  Font.caption2.copy(fontSize = 10.sp, lineHeight = 12.sp, fontWeight = FontWeight.Bold, color = color, fontFamily = BloomFonts.sans())

/** The width in dp of a count's number ([badgeLabel]), measured as it is drawn; none for a dot. */
@Composable @androidx.compose.ui.UiComposable
private fun badgeTextWidth(badge: TabBadge): Float? {
  val label = badgeLabel(badge.count) ?: return null
  val measurer = androidx.compose.ui.text.rememberTextMeasurer()
  val style = badgeNumberStyle(Colors.onPrimary)
  val density = LocalDensity.current
  return with(density) { measurer.measure(label, style, maxLines = 1).size.width.toDp().value }
}

/**
 * A destination's mark ([TabBadge]) drawn over what it marks, where [badgeFrame] puts it on a glyph the size of the content (a dot, or its number
 * in a pill, `99+` past 99, as wide as its digits), in its tone. [ring]: a ring that colour round it, for content that leaves no cut of its own;
 * [fill] and [text]: the mark's and its number's colours in place of the tone's (on the accent's fill). One mark for the bottom bar's tabs and
 * `.glyphBadge` (the DOM's `destinationMark`). It is drawn, never clipped, past the content's box. It adds no semantics node: the destination's
 * description names it.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun Modifier.destinationMark(badge: TabBadge?, ring: Color? = null, ringWidth: Dp = ChromeMetrics.bareBadgeRing, fill: Color? = null, text: Color? = null, besideLabel: Boolean = false): Modifier {
  if (badge == null) return this
  val tone = fill ?: badge.tone.color()
  val label = badgeLabel(badge.count)
  val textWidth = badgeTextWidth(badge)
  val measurer = androidx.compose.ui.text.rememberTextMeasurer()
  val numberStyle = badgeNumberStyle(text ?: Colors.onPrimary)
  return drawWithContent {
    drawContent()
    val frame = badgeFrame(size.width / density, textWidth).let { if (besideLabel) it.besideLabel() else it }
    val w = frame.width.dp.toPx()
    val h = frame.height.dp.toPx()
    val left = if (layoutDirection == LayoutDirection.Rtl) size.width - frame.right.dp.toPx() else frame.left.dp.toPx()
    val top = frame.top.dp.toPx()
    if (ring != null) {
      val r = ringWidth.toPx()
      drawRoundRect(ring, Offset(left - r, top - r), Size(w + 2 * r, h + 2 * r), androidx.compose.ui.geometry.CornerRadius(h / 2 + r, h / 2 + r))
    }
    drawRoundRect(tone, Offset(left, top), Size(w, h), androidx.compose.ui.geometry.CornerRadius(h / 2, h / 2))
    if (label != null) {
      val measured = measurer.measure(label, numberStyle, maxLines = 1)
      drawText(measured, topLeft = Offset(left + (w - measured.size.width) / 2, top + (h - measured.size.height) / 2))
    }
  }
}

/**
 * `.glyphBadge(badge, selected)`: a destination's mark on a glyph that is not a tab's (a sidebar row's icon or avatar), the bottom bar's own
 * ([destinationMark]), with a ring of the page round it, as the DOM draws it. `selected`: the glyph sits on the accent's fill (a row in
 * front), so the mark takes the colour on that fill and a ring of the fill. The glyph keeps its size; `none` draws nothing.
 */
fun Modifier.bloomGlyphBadge(badge: TabBadge?, selected: Boolean = false): Modifier = if (badge == null) this else composed {
  destinationMark(
    badge,
    besideLabel = true,
    ring = if (selected) Colors.primary else Colors.background,
    fill = if (selected) Colors.onPrimary else null,
    text = if (selected) Colors.primary else null,
  )
}

/**
 * The bar's floating action, the view `NavigationStack(action:)` and `BottomBar(…).action(…)` take alike: Bloom's Button (ADR 0015), the accent's
 * tinted glass, rounded 17 of the bar's height 62 (at least as wide), its views in a row with their glyphs at 26. It draws nothing of its own.
 */
@Composable @androidx.compose.ui.UiComposable
fun FAB(
  modifier: Modifier = Modifier,
  label: String? = null,
  onPress: (() -> Unit)? = null,
  // `.onLongPress { }`: a hold runs it and not the press.
  onLongPress: (() -> Unit)? = null,
  content: @Composable () -> Unit,
) {
  val side = ChromeMetrics.barHeight
  Button(
    content = { CompositionLocalProvider(LocalIconSize provides 26.dp) { ButtonRow { content() } } },
    onPress = onPress,
    size = ButtonSize.large,
    style = ButtonStyle.glassProminent,
    tint = Tone.primary,
    label = label,
    shape = ButtonShape.rounded,
    onLongPress = onLongPress,
    height = side,
    modifier = modifier.defaultMinSize(minWidth = side),
  )
}

/** A glyph at a size in dp (the icon scale's sizes are tokens; the chrome's are Bloom's numbers). */
@Composable @androidx.compose.ui.UiComposable
internal fun GlyphOf(icon: IconData, size: Dp, color: Color, cut: BadgeCut? = null) {
  Canvas(Modifier.size(size)) {
    val s = this.size.width / icon.width
    val draw: androidx.compose.ui.graphics.drawscope.DrawScope.() -> Unit = {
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
    if (cut == null) {
      draw()
    } else {
      // A badge on the glyph leaves a ring of the page round itself: the glyph is drawn but for the badge's box grown by the ring.
      val grow = cut.ring.toPx()
      val hole = Path().apply {
        addRoundRect(
          androidx.compose.ui.geometry.RoundRect(
            cut.left.toPx() - grow, cut.top.toPx() - grow, (cut.left + cut.width).toPx() + grow, (cut.top + cut.height).toPx() + grow,
            androidx.compose.ui.geometry.CornerRadius(cut.height.toPx() / 2 + grow),
          ),
        )
      }
      clipPath(hole, androidx.compose.ui.graphics.ClipOp.Difference) { draw() }
    }
  }
}

/**
 * A toolbar item that appears or leaves with its context (an `if` in `.toolbar { … }`): it grows in from 0.7 and fades in, or shrinks to 0.7 and
 * fades out, over 300 ms on `withTiming`'s curve (the old kit's ScaleAndFadeIn and ScaleAndFadeOut), as the DOM's toolbar plays them
 * (`top-toolbar.ts`). A leaving item is a picture of its last frame, keeping its room and out of reach until it has gone: it is not composed again
 * with a context it no longer has. The first composition plays nothing, so a screen's toolbar does not play its items in as the screen comes.
 */
@Composable @androidx.compose.ui.UiComposable
fun ToolbarItemPresence(visible: Boolean, content: @Composable () -> Unit) {
  // A media's items follow the media under them (a story's sound for the item that has one) and change with it, at once.
  if (LocalMediaToolbar.current) {
    if (visible) content()
    return
  }
  val progress = remember { androidx.compose.animation.core.Animatable(if (visible) 1f else 0f) }
  LaunchedEffect(visible) { progress.animateTo(if (visible) 1f else 0f, ToolbarItemMotion) }
  if (!visible && progress.value == 0f) return
  val picture = androidx.compose.ui.graphics.rememberGraphicsLayer()
  var room by remember { mutableStateOf(androidx.compose.ui.unit.IntSize.Zero) }
  val density = LocalDensity.current
  val motion = Modifier.graphicsLayer {
    val p = progress.value
    alpha = p
    scaleX = 0.7f + 0.3f * p
    scaleY = 0.7f + 0.3f * p
  }
  if (visible) {
    Box(
      motion.onSizeChanged { room = it }.drawWithContent {
        picture.record { this@drawWithContent.drawContent() }
        drawLayer(picture)
      },
      contentAlignment = Alignment.Center,
    ) { content() }
  } else {
    Box(
      motion
        .size(with(density) { room.width.toDp() }, with(density) { room.height.toDp() })
        .clearAndSetSemantics {}
        .drawBehind { drawLayer(picture) },
    )
  }
}

/** A toolbar item's appearing and leaving: `withTiming`'s 300 ms on `Easing.inOut(Easing.quad)`. */
private val ToolbarItemMotion = tween<Float>(300, easing = androidx.compose.animation.core.CubicBezierEasing(0.455f, 0.03f, 0.515f, 0.955f))

/** Whether the views drawn are a top toolbar's controls (Bloom's floating size, glass islands). */
internal val LocalTopToolbarControls = staticCompositionLocalOf { false }

/** Whether the views drawn are a media's toolbar's items ([MediaToolbar]): they come and go at once. */
internal val LocalMediaToolbar = staticCompositionLocalOf { false }
/** A bar inside a panel follows the scroll of that panel alone. */
internal val LocalPanelBarFold = staticCompositionLocalOf<BarFold?> { null }
internal val LocalFloatingBottomToolbarInput = staticCompositionLocalOf { false }
internal val LocalBottomToolbarSearchControls = staticCompositionLocalOf { false }

/** A joined group shares its body. Separated groups share only the control size. */
internal val LocalButtonGroup = staticCompositionLocalOf { false }
internal val LocalSeparatedButtonGroup = staticCompositionLocalOf { false }

/** Layout of the action slots only, outside an individual button's label or the toolbar title. */
internal val LocalToolbarActions = staticCompositionLocalOf { false }

/** Inside a top toolbar's trailing controls (its actions), where `.onToolbarRoom` reports a room. */
internal val LocalTopToolbarTrailing = staticCompositionLocalOf { false }

/**
 * `.onToolbarRoom { width in … }`: the widest the top toolbar action this view is in can grow before it takes room from the title or
 * the leading views, as the DOM's (`geometry.ts`): the width the trailing controls give it ([TrailingToolbarItems] measures each
 * control with what the ones after it leave), told after each layout that changes it; none outside a top toolbar's actions. It is
 * read from the constraints the view is measured with, never from its own size, so a view that grows to the room it is told does not
 * change it.
 */
fun Modifier.bloomOnToolbarRoom(handler: (Double?) -> Unit): Modifier = composed {
  val call by androidx.compose.runtime.rememberUpdatedState(handler)
  val last = remember { arrayOf<Any?>(Unit) }
  val report = { room: Double? ->
    if (last[0] != room) {
      last[0] = room
      call(room)
    }
  }
  if (!LocalTopToolbarTrailing.current) {
    androidx.compose.runtime.SideEffect { report(null) }
    this
  } else {
    val density = androidx.compose.ui.platform.LocalDensity.current.density
    layout { measurable, constraints ->
      val room = if (constraints.hasBoundedWidth) kotlin.math.floor(constraints.maxWidth / density + 0.01).toDouble() else null
      report(room)
      val placeable = measurable.measure(constraints)
      layout(placeable.width, placeable.height) { placeable.place(0, 0) }
    }
  }
}

/** A surrounding stack's control size. A group can set its own for its whole island. */
val LocalBloomControlSize = staticCompositionLocalOf<ControlSize?> { null }

/** Navigation's opt-in control scale. Scoped to a view, including its menus and sheets. */
val adaptiveControls = so.oxy.bloom.std.EnvironmentKey("adaptiveControls", default = false)

/** Unstyled galleries inherit the presentation from the app or panel that opened them. */
val adaptiveGalleries = so.oxy.bloom.std.EnvironmentKey("adaptiveGalleries", default = false)

internal val adaptiveTouch: Boolean
  @Composable get() = adaptiveControls.current && !LocalTv.current

/** The dock and its generated editor share the ComposerBar scale. */
val dockControlEdge: Double
  @Composable get() = if (adaptiveTouch) islandEdge else outerDiscEdge

val dockActionEdge: Double
  @Composable get() = if (adaptiveTouch) ChromeMetrics.touchTarget.value.toDouble() else controlEdge

internal val inheritedButtonSize: ButtonSize
  @Composable get() = LocalBloomControlSize.current?.let { ButtonSize.valueOf(it.name) } ?: ButtonSize.regular

/**
 * The control size where a toolbar button stands, the one height of a button alone and of a group's island (`docs/toolbar-contract.md` §7):
 * the regular Button's ([buttonRung]: 44 on a touch screen, as the web's `--bl-control-regular` under touch and iOS's), so a group
 * stands as high as a text Button of the same size beside it (Mention's profile: Edit Profile and Insights, Settings, "…"); the
 * control scale's `md` (36) in a bottom toolbar's search plate. [ChromeButton] is that high alone or grouped, and [ButtonGroup] is
 * exactly that high around its buttons, with no room of its own.
 */
internal val chromeControl: Dp
  @Composable get() = toolbarControl()

/** The outside edge belongs to the toolbar. Only controls *inside* another
 * surface (e.g. search or transport) use the inset control size. */
@Composable @androidx.compose.ui.UiComposable
internal fun toolbarControl(joined: Boolean = false): Dp = when {
  joined -> dockActionEdge.dp
  LocalBottomToolbarSearchControls.current -> buttonRung(ButtonSize.md).first
  LocalFloatingBottomToolbarInput.current -> dockControlEdge.dp
  !LocalTopToolbarControls.current && LocalBloomControlSize.current != null ->
    buttonRung(inheritedButtonSize).first.coerceAtLeast(if (adaptiveTouch) ChromeMetrics.touchTarget else 0.dp)
  else -> ChromeMetrics.control
}

/**
 * Bloom's `TopToolbar`, its `floating` presentation: one row 6 below the screen's top (the status
 * bar's edge), the leading
 * controls from the start (12 in), the actions at the end (20 in), each an island of glass 44
 * high, 8 apart, and the title between them (centred in the room left, or at the start). Over the
 * content, which scrolls under it: the window draws its glass ([FloatingRegion]). `backLabel`: the
 * back button's accessible name (`.backLabel(…)`).
 */
@Composable @androidx.compose.ui.UiComposable
fun TopToolbar(
  title: String? = null,
  titleView: (@Composable () -> Unit)? = null,
  titleAlign: TextAlignment = TextAlignment.start,
  titleWeight: FontWeight? = null,
  titleVisual: (@Composable () -> Unit)? = null,
  onTitle: (() -> Unit)? = null,
  titleLabel: String? = null,
  titleLayout: TitleLayout = TitleLayout.inline,
  titleAppearance: TitleAppearance = TitleAppearance.plain,
  subtitle: (() -> String?)? = null,
  subtitleView: (@Composable () -> Unit)? = null,
  leading: (@Composable () -> Unit)? = null,
  toolbar: (@Composable () -> Unit)? = null,
  onBack: (() -> Unit)? = null,
  backHidden: Boolean = false,
  backLabel: String = so.oxy.bloom.std.BloomWords.back,
  titleReveal: TitleReveal = TitleReveal.always,
  titleDisplay: TitleDisplay = TitleDisplay.inline,
  scrollEdge: ScrollEdge? = null,
  presentation: TopToolbarPresentation = TopToolbarPresentation.floating,
  modifier: Modifier = Modifier,
  search: (@Composable () -> Unit)? = null,
  tone: TopToolbarTone = TopToolbarTone.default,
  accessory: (@Composable () -> Unit)? = null,
  headingLevel: Number? = 1,
) {
  // `.headingLevel(n)`: the title is a heading for TalkBack, which has no levels (the web's `aria-level`, SwiftUI's `.h2`); `none` takes
  // it off, as the web's `.headingLevel(none)` does.
  val titleHeading = headingLevel != null
  // The screen's top chrome stack (ADR 0020): the toolbar's fill, edge and dock, and a pull's stretch, are its state, read where the bar
  // lays out and draws, never while it composes.
  val stack = LocalChromeStack.current
  // A section's toolbar speaks for no screen: it touches none of the screen's chrome (its edge, its status bar, its Back, its sheet's close).
  if (presentation == TopToolbarPresentation.section) {
    SectionToolbar(title, titleView, titleWeight, leading, toolbar, modifier, titleHeading)
    return
  }
  // A media's toolbar speaks for its media: none of the screen's chrome, but the close of the sheet the media is shown in.
  if (presentation == TopToolbarPresentation.media) {
    MediaToolbar(title, titleView, leading, toolbar, modifier)
    return
  }
  val m = ChromeMetrics
  RecomposeProbe.hit("TopToolbar")
  val expanded = androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
  val searching = search != null && expanded.value
  // An untitled bar gives its centre to search. Both sides measure their controls first.
  val searchInTitle = search != null && title.isNullOrEmpty() && titleVisual == null && titleView == null
  val pushed = LocalPushedScreen.current
  // A screen pushed over another draws Back by itself (SwiftUI's navigation bar does): the screen's
  // own `.onBack` when it has one, else the stack's, unless `.navigationBarBackButtonHidden()`.
  val hidden = backHidden || LocalBackHidden.current
  val back: (() -> Unit)? = onBack ?: if (pushed && !hidden) ::dismiss else null
  val sheetClose = LocalSheetDismiss.current
  SheetToolbarBack(onBack)
  // A root screen's toolbar (no Back, not a sheet's or a dialog's) leads with what the shell around it gives, where a pushed screen has Back.
  val rootLeading = if (back == null && sheetClose == null) LocalRootToolbarLeading.current else null
  // Every screen's toolbar (root or pushed, not a sheet's or a dialog's) ends with what the shell around it gives, after its own actions.
  val rootTrailing = if (sheetClose == null) LocalRootToolbarTrailing.current else null
  val lift = if (pushed) m.pushedLift else 0.dp
  val foot = if (pushed) m.pushedFoot else 0.dp
  val scroll = stack
  val density = LocalDensity.current
  // The sheet's grabber, when this toolbar is its screen's in a sheet ([SheetGrabberSlot]): the first row of its band, in flow.
  val grabber = LocalToolbarGrabber.current
  val grabberRoom = grabber?.strip ?: 0.dp
  // Over media (`.tone(.onImage)`): whether a video of the screen covers the line of the row's foot, and the toolbar's own look (1) or the glyphs alone (0).
  val rowFoot = remember { androidx.compose.runtime.mutableFloatStateOf(Float.NaN) }
  val overMedia by remember(tone, scroll) {
    androidx.compose.runtime.derivedStateOf {
      val line = rowFoot.floatValue
      // Only a video suppresses the edge. A still cover keeps the continuous gradient from the first scroll pixel.
      tone == TopToolbarTone.onImage && scroll != null && !line.isNaN() &&
        scroll.media.values.any { (top, bottom) -> top < line && bottom > line }
    }
  }
  // A full-width cover owns the status strip, including after scrolling
  // from its photo to the page's tinted background.
  val statusEdge = StatusBarOverMedia(tone == TopToolbarTone.onImage, overMedia)
  val ownLook = androidx.compose.animation.core.animateFloatAsState(if (overMedia) 0f else 1f, tween(200), label = "toolbar over media")
  // A row the screen's list pins under the top toolbar (a feed's tab strip): the top toolbar's opaque fill follows the stack whatever
  // `titleReveal` says, as `TopToolbar.tsx` draws its fill; `titleReveal` drives the title alone. Read while composing only to know whether
  // there is a fill to draw: it changes as pinned rows come and go, never as they scroll.
  val docking = scroll?.pins() == true
  // Behind the islands, from the window's top (over the status bar) to the top toolbar's foot: the
  // scrim (`.scrollEdge`), fading out as content goes under the stack's pinned row, and the toolbar's opaque fill over that content.
  val floating = presentation == TopToolbarPresentation.floating
  // A bar that is the view's own (`.presentation(.content)`): no islands, no title, no veil; its edge is the soft fade or none.
  val free = presentation == TopToolbarPresentation.content
  val stackedVisual = titleVisual != null && titleLayout == TitleLayout.stacked
  // A stacked title hangs below the row: its height is told to the screen, whose band reaches its foot (none while it is not stacked).
  val titleRoom = LocalTopToolbarTitleHeight.current
  androidx.compose.runtime.DisposableEffect(titleRoom, stackedVisual) {
    if (!stackedVisual) titleRoom?.intValue = 0
    onDispose { titleRoom?.intValue = 0 }
  }
  // Inset titles keep a reading gradient. Overlay artwork starts clear.
  val overlay = LocalTopToolbarPlacement.current == ChromePlacement.overlay || tone == TopToolbarTone.onImage
  val edge = scrollEdge ?: if (free) ScrollEdge.none else ScrollEdge.auto
  // The toolbar is the stack's first member: its presentation and edge are what the stack's fill and edge are derived for.
  val stackToolbar = when (presentation) {
    TopToolbarPresentation.floating -> StackToolbar.floating
    TopToolbarPresentation.content -> StackToolbar.content
    else -> StackToolbar.bar
  }
  val stackEdge = when (edge) {
    ScrollEdge.auto -> if (overlay) StackEdge.auto else StackEdge.inset
    ScrollEdge.always -> StackEdge.always
    ScrollEdge.soft, ScrollEdge.softToolbar -> StackEdge.soft
    ScrollEdge.none -> StackEdge.none
  }
  if (stack != null) {
    androidx.compose.runtime.DisposableEffect(stack, stackToolbar, stackEdge) {
      stack.toolbar = stackToolbar
      stack.edge = stackEdge
      onDispose {
        if (stack.toolbar == stackToolbar && stack.edge == stackEdge) {
          stack.toolbar = StackToolbar.none
          stack.edge = StackEdge.none
        }
      }
    }
  }
  val softEdge = LocalSoftEdge.current
  androidx.compose.runtime.DisposableEffect(softEdge, edge, floating, free) {
    softEdge?.value = if ((floating || free) && (edge == ScrollEdge.soft || edge == ScrollEdge.softToolbar)) edge else null
    onDispose { softEdge?.value = null }
  }
  if (free) {
    // The view across the row, as it is: the bar's room is what it measures (told to the screen, whose content starts below it).
    val room = LocalTopToolbarContentHeight.current
    androidx.compose.runtime.DisposableEffect(room) { onDispose { room?.value = 0.dp } }
    Column(
      modifier.fillMaxWidth().onSizeChanged { size -> room?.value = with(density) { (size.height.toDp() - grabberRoom).coerceAtLeast(0.dp) } },
    ) {
      if (grabber != null) SheetGrabber(onPress = grabber.onPress)
      titleView?.invoke()
    }
    return
  }
  val progressive = edge == ScrollEdge.auto
  // `.accessory { … }` (a page's tabs): a row under the bar's row, `topToolbarGap` below it, 12 in from each side and 12 above the bar's foot (the
  // old kit's `accessory`, as the DOM draws it). Its room below the band is measured and told to the screen, whose content starts under it; the
  // edge and the docked fill reach its foot.
  val accessoryRoom = LocalTopToolbarAccessoryHeight.current
  // The toolbar's own edge and fill reach the accessory's foot (read while composing: only the edge follows a frame later).
  // The glass samples the same band that reserves room in the scroller.
  // A hanging portrait and a pinned message each contribute exactly once.
  val extra = with(density) {
    topToolbarReserve(
      m.control.roundToPx(),
      if (stackedVisual) titleRoom?.intValue ?: 0 else 0,
      if (accessory != null) accessoryRoom?.intValue ?: 0 else 0,
    ).toDp()
  }
  androidx.compose.runtime.DisposableEffect(accessoryRoom) { onDispose { accessoryRoom?.intValue = 0 } }
  // `.titleDisplay(.large)`: the screen's speaking scroll draws the large title as its first row; the bar's title waits for it to pass.
  val large = titleDisplay == TitleDisplay.large && title != null && scroll != null
  val largeSubtitle = if (large) subtitle?.invoke() else null
  val largeRow: (@Composable () -> Unit)? = if (large && scroll != null && title != null) {
    remember(scroll, title, largeSubtitle, titleHeading) { { LargeTitle(title, largeSubtitle, scroll, titleHeading) } }
  } else null
  androidx.compose.runtime.DisposableEffect(scroll, largeRow) {
    if (scroll != null && largeRow != null) scroll.largeTitle = largeRow
    onDispose { if (scroll != null && largeRow != null && scroll.largeTitle === largeRow) scroll.largeTitle = null }
  }
  if (scroll != null && (docking || !floating || (edge != ScrollEdge.none && edge != ScrollEdge.soft && edge != ScrollEdge.softToolbar))) {
    val status = WindowInsets.statusBars.union(WindowInsets.displayCutout).exclude(LocalAppConsumedInsets.current).asPaddingValues().calculateTopPadding()
    // An overlay belongs to the screen behind it (artwork, album,
    // profile). Use that backing for both the fade and the glass.
    val fill = if (overlay) LocalScreenBackdrop.current?.background ?: LocalBacking.current ?: Colors.surfaceFill else Colors.surfaceFill
    // The edge effect (the surface's gradient) lives inside the toolbar's box: from the window's top, over the status
    // bar and the cutout, to the toolbar's foot (its band under its controls, and its accessory's), where the content starts, with
    // no tail past it. The curve holds the surface under the controls without shortening the ramp as the page scrolls.
    val edgeBox = status + grabberRoom + lift + m.topToolbarBand + foot + extra
    Box(
      Modifier.fillMaxWidth().layout { measurable, constraints ->
        val up = status.roundToPx()
        // The edge, a bar's fill and the stuck fill span the band to the toolbar's foot, which a pull's stretch moves down (the stack's
        // [ChromeStack.stretch], read as it is laid out): the band grows with it, as the content under it flows down by as much.
        val tall = edgeBox.roundToPx() + scroll.stretchPx()
        val placeable = measurable.measure(constraints.copy(minHeight = tall, maxHeight = tall))
        layout(placeable.width, 0) { placeable.place(0, -up) }
      }
        // What the toolbar paints (its edge, a bar's fill, the docked fill) is what its glass buttons sit on: told to the screen's glass,
        // which composites over it ([chromeBacking]), so a button on the docked fill is glass on that fill, never a hole to the content.
        // Its look over media is a layer inside the recording: the glass reads the fill as it is drawn.
        .chromeBacking(LocalScreenBackdrop.current)
        .graphicsLayer { alpha = ownLook.value },
    ) {
      if (progressive || edge == ScrollEdge.always) {
        // The edge is a plain gradient of the surface it sits on (ADR 0015, the web's `--bl-edge-fade`). It holds from the window's
        // top to where the ramp starts, fading to nothing at the toolbar's foot on the smoothstep over `min(48, the box)`, never past it.
        // The stack's edge: `auto` arrives with the scroll (its first `STACK_EDGE_SCROLL`), and the stuck fill takes it over.
        val ramp = minOf(ProgressiveEdgeRamp.lengthDp.dp, edgeBox)
        Column(
          Modifier.fillMaxSize().graphicsLayer { alpha = scroll.state(this).edge },
        ) {
          Box(Modifier.fillMaxWidth().weight(1f).background(fill))
          ToolbarEdgeScrim(color = fill, modifier = Modifier.height(ramp))
        }
      }
      if (docking && edge != ScrollEdge.none) {
        // A live strip takes over from the edge only while it docks.
        // The controls above it keep their own material.
        Box(
          Modifier
            .fillMaxSize()
            .graphicsLayer { alpha = scroll.state(this).fill }
            .background(fill),
        )
      }
    }
  }
  FloatingRegion {
    Column(Modifier.fillMaxWidth().then(statusEdge)) {
      // A sheet's grabber is the band's first row: the toolbar's row under it, the edge and fill from its top ([SheetGrabberSlot]).
      if (grabber != null) SheetGrabber(onPress = grabber.onPress)
      CompositionLocalProvider(
        LocalTopToolbarControls provides true,
        LocalBloomButtonStyle provides (if (floating) ButtonStyle.glass else LocalBloomButtonStyle.current),
      ) {
        // A centred title is the middle slot of three: the sides weigh the same and the title takes its own size (at most the width less what the
        // sides keep), so it is at the centre of the row whatever the sides hold. Nothing is measured and handed back: the row only distributes.
        val symmetric = titleAlign == TextAlignment.center && !searching && !searchInTitle
        val reveal = when {
          // From 35 % of the large title's line scrolled under the bar, over the next 55 % (the DOM's `revealTitle`).
          large && scroll != null -> Modifier.graphicsLayer {
            val line = scroll.largeTitleHeight.takeIf { it > 0f } ?: 44.dp.toPx()
            alpha = ((scroll.offsetPx() - line * 0.35f) / (line * 0.55f)).coerceIn(0f, 1f)
          }
          titleReveal == TitleReveal.onDock && scroll != null -> Modifier.graphicsLayer { alpha = scroll.state(this).stuck }
          // Over media: the title comes as the video leaves the row.
          titleReveal == TitleReveal.onScroll && tone == TopToolbarTone.onImage && scroll?.media?.isNotEmpty() == true ->
            Modifier.graphicsLayer { alpha = ownLook.value }
          titleReveal == TitleReveal.onScroll && scroll != null ->
            Modifier.graphicsLayer { alpha = (scroll.offsetPx() / 20.dp.toPx()).coerceIn(0f, 1f) }
          else -> Modifier
        }
        // An inline visual without text is the whole title. Measure its real size before
        // a trailing label can expand and consume the space reserved for the mark.
        val markOnly = titleVisual != null && !stackedVisual && titleView == null && title.isNullOrEmpty() &&
          subtitle == null && subtitleView == null && titleAppearance == TitleAppearance.plain
        val titleBlock: @Composable () -> Unit = {
          when {
            searchInTitle && search != null -> CompositionLocalProvider(LocalTopToolbarSearch provides expanded) { search() }
            searching -> Unit
            // A view in the title's place (an app's mark): drawn at the top toolbar's 28.
            titleView != null -> CompositionLocalProvider(LocalIconSize provides 28.dp) { titleView() }
            // React Native's TopToolbar title: a heading, `headline-medium` (16/22, 500) in
            // Bloom's display face, as React Native's `Text` draws a heading on a phone.
            // Under a large title the bar's title is the second level and its second line is the large title's.
            title != null || titleVisual != null -> ToolbarIdentity(
              if (markOnly) null else title, titleVisual, titleLayout, titleAppearance, titleAlign == TextAlignment.center, if (large) null else subtitle,
              if (large) null else subtitleView, titleWeight, titleHeading,
            )
          }
        }
        val leadingControls: @Composable () -> Unit = {
          Row(horizontalArrangement = Arrangement.spacedBy(m.topToolbarGap), verticalAlignment = Alignment.CenterVertically) {
            if (!searching) {
              if (back != null) TopToolbarIconButton(Icons.arrowLeft, backLabel, back)
              if (rootLeading != null) CompositionLocalProvider(LocalToolbarActions provides true) { rootLeading() }
              if (leading != null) CompositionLocalProvider(LocalToolbarActions provides true) { leading() }
            }
          }
        }
        val trailingControls: @Composable () -> Unit = {
          TrailingToolbarItems(m.topToolbarGap) {
            if (!searching && toolbar != null) {
              CompositionLocalProvider(LocalToolbarActions provides true, LocalTopToolbarTrailing provides true) { toolbar() }
            }
            if (!searching && rootTrailing != null) {
              CompositionLocalProvider(LocalToolbarActions provides true, LocalTopToolbarTrailing provides true) { rootTrailing() }
            }
            if (search != null && !searchInTitle) CompositionLocalProvider(LocalTopToolbarSearch provides expanded) { search() }
            // A toolbar drawn in a sheet is the sheet's chrome: it ends with the sheet's close (`LocalSheetDismiss`, `Sheets.kt`).
            if (!searching && sheetClose != null) TopToolbarIconButton(Icons.close, so.oxy.bloom.std.BloomWords.close, sheetClose)
          }
        }
        val hasLeading = !searching && (back != null || rootLeading != null || leading != null)
        val hasTrailing = (search != null && !searchInTitle) || (!searching && (toolbar != null || sheetClose != null || rootTrailing != null))
        Row(
          // A bar with a width of its own (`.frame(maxWidth:)`: the column's) sits in the middle of the room it is given; without one the line changes nothing.
          modifier = Modifier.wrapContentWidth(Alignment.CenterHorizontally).then(modifier).fillMaxWidth()
            // The row stays in the middle of a band a pull stretches (the stack's stretch, read as it is laid out): the band grows by it and
            // the row sits half of it lower, so the accessory under it and the content keep to the band's foot.
            .layout { measurable, constraints ->
              val grown = stack?.stretchPx() ?: 0
              val placeable = measurable.measure(constraints)
              layout(placeable.width, placeable.height + grown) { placeable.place(0, grown / 2) }
            }
            .padding(top = m.topToolbarInset(pushed)).height(m.control)
            .then(
            // The centred layout includes each outer inset in that side's measured width.
            if (symmetric) Modifier else Modifier.padding(start = m.topToolbarStart, end = m.topToolbarEnd),
          ).then(
            // The line a video over media is read against: the row's foot, in the window.
            if (tone == TopToolbarTone.onImage) Modifier.onGloballyPositioned { rowFoot.floatValue = it.positionInWindow().y + it.size.height } else Modifier,
          ),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          // A stacked identity hangs below the row: it is not held to the row's height, and its top is the row's.
          val hanging = if (stackedVisual) Modifier.align(Alignment.Top).wrapContentHeight(Alignment.Top, unbounded = true) else Modifier
          val press = if (onTitle != null && !searching) Modifier.titlePress(titleLabel ?: title ?: "", subtitle, onTitle) else Modifier
          // Written as it is measured, inside the hanging box (after its unbounded wrap): the title's own height, not the row's. The screen
          // measures its toolbar before its content, so the content keeps clear of it in the same pass.
          val told = if (stackedVisual && titleRoom != null) Modifier.layout { measurable, constraints ->
            val placeable = measurable.measure(constraints)
            if (titleRoom.intValue != placeable.height) titleRoom.intValue = placeable.height
            layout(placeable.width, placeable.height) { placeable.place(0, 0) }
          } else Modifier
          if (symmetric) {
            CentredToolbarRow(leadingControls, trailingControls, stackedVisual, hasLeading, hasTrailing, markOnly) {
              Box(hanging.then(reveal).then(press).then(told), contentAlignment = Alignment.Center) { titleBlock() }
            }
          } else {
            // A start-aligned title follows the leading controls by the row's gap and its own inset (Bloom's `START_GAP` + `TITLE_PADDING`: 12, at
            // React Native's x on the 8a) and ends a gap before the trailing ones.
            if (hasLeading) leadingControls()
            Box(
              hanging.weight(1f).then(reveal).then(press).then(told)
                .padding(start = if (hasLeading) m.topToolbarGap + (if (searchInTitle) 0.dp else m.titleInset) else 0.dp, end = if (hasTrailing) m.topToolbarGap else 0.dp),
              contentAlignment = if (searchInTitle) Alignment.CenterEnd else if (stackedVisual) Alignment.TopStart else Alignment.CenterStart,
            ) { titleBlock() }
            if (hasTrailing) trailingControls()
          }
        }
      }
      if (accessory != null) {
        // Its insets round what it draws, and none while it draws nothing (`.accessory { if filters { … } }`): the bar is then as it is without one.
        Box(
          Modifier
            .fillMaxWidth()
            .layout { measurable, constraints ->
              val side = m.topToolbarStart.roundToPx()
              val above = m.topToolbarGap.roundToPx()
              val inner = measurable.measure(constraints.offset(horizontal = -2 * side, vertical = -(above + side)))
              val height = if (inner.height == 0) 0 else inner.height + above + side
              // Written as it is measured (the screen measures its toolbar before its content): its room below the band.
              val room = if (height == 0) 0 else height - above
              if (accessoryRoom != null && accessoryRoom.intValue != room) accessoryRoom.intValue = room
              layout(constraints.fillWidth(inner.width + 2 * side), height) { if (height > 0) inner.placeRelative(side, above) }
            },
        ) { accessory() }
      }
    }
  }
}

/**
 * `TopToolbar(title).presentation(.section)`: the toolbar of a section of the content (a feed band's "Who to follow" and its "See more"), as
 * SwiftUI's section header with its trailing button and the DOM's `bl-section-toolbar`: one row in the flow, as wide as its column and as tall as
 * what it holds, with no inset (the section pads it), no edge, no Back and no close. The title is the headline in bold (16 on 24) in the text face, one line that
 * ends in an ellipsis, a heading; the items are the Buttons as written (the control scale's sizes, not the floating chrome's islands), 8 apart.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun SectionToolbar(
  title: String?,
  titleView: (@Composable () -> Unit)?,
  titleWeight: FontWeight?,
  leading: (@Composable () -> Unit)?,
  toolbar: (@Composable () -> Unit)?,
  modifier: Modifier = Modifier,
  titleHeading: Boolean = true,
) {
  Row(
    modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    leading?.invoke()
    Box(Modifier.weight(1f).titleHeading(titleHeading)) {
      when {
        titleView != null -> titleView()
        title != null -> BasicText(
          title,
          style = Font.headlineBold.copy(color = Colors.foreground, fontFamily = BloomFonts.sans(), lineHeight = 24.sp)
            .let { if (titleWeight != null) it.copy(fontWeight = titleWeight) else it },
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
      }
    }
    toolbar?.invoke()
  }
}

/**
 * `.presentation(.media)`, as the DOM's `bl-media-toolbar` draws it: the toolbar of a piece of media, drawn over it where it is written (a
 * story's author, time, sound and menu over its picture), in the flow as a section's is ([SectionToolbar]): its title the app's view across
 * the title's room, its items as written, 8 apart, and after them the close of the sheet the media is shown in ([LocalSheetDismiss]), drawn
 * as the media's own controls are: the glyph alone, plain, white over the picture. It speaks for no screen (no Back, no edge, no status bar),
 * and its items change with the media at once ([LocalMediaToolbar]).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun MediaToolbar(
  title: String?,
  titleView: (@Composable () -> Unit)?,
  leading: (@Composable () -> Unit)?,
  toolbar: (@Composable () -> Unit)?,
  modifier: Modifier = Modifier,
) {
  val close = LocalSheetDismiss.current
  CompositionLocalProvider(LocalMediaToolbar provides true) {
    HStack(alignment = VAlign.center, spacing = Space.sm, modifier = modifier.bloomFrame(width = Length.full)) {
      leading?.invoke()
      Box(Modifier.weight(1f)) {
        when {
          titleView != null -> titleView()
          // A title in words is a line of the media's text, as the DOM's (the media's own type, one line).
          title != null -> Text(title, lines = 1L)
        }
      }
      toolbar?.invoke()
      if (close != null) {
        Button({
          Icon(Icons.close, foreground = Colors.white)
        }, iconOnly = true, style = ButtonStyle.plain, tint = Tone.neutral, label = so.oxy.bloom.std.BloomWords.close, onPress = { close() })
      }
    }
  }
}

/**
 * The trailing controls in a row that never runs past its room (the DOM's `onToolbarRoom`): measured from the trailing edge, the last
 * first, each given what the ones after it leave, so the controls at the edge (a bell, a close) keep their size and one before them that
 * grows (Ask Alia reading a suggestion) takes at most the room left and narrows inside it, never over the title or the leading side.
 */
@Composable @androidx.compose.ui.UiComposable
private fun TrailingToolbarItems(gap: Dp, content: @Composable () -> Unit) {
  Layout(content) { measurables, constraints ->
    val space = gap.roundToPx()
    val bounded = constraints.maxWidth != androidx.compose.ui.unit.Constraints.Infinity
    var room = constraints.maxWidth
    val placeables = arrayOfNulls<androidx.compose.ui.layout.Placeable>(measurables.size)
    for (i in measurables.indices.reversed()) {
      val max = if (bounded) room.coerceAtLeast(0) else androidx.compose.ui.unit.Constraints.Infinity
      val placeable = measurables[i].measure(constraints.copy(minWidth = 0, maxWidth = max))
      placeables[i] = placeable
      if (bounded) room -= placeable.width + if (i > 0) space else 0
    }
    val shown = placeables.filterNotNull()
    val width = (shown.sumOf { it.width } + space * (shown.size - 1).coerceAtLeast(0))
      .let { if (bounded) it.coerceAtMost(constraints.maxWidth) else it }
      .coerceAtLeast(constraints.minWidth)
    val height = (shown.maxOfOrNull { it.height } ?: 0).coerceIn(constraints.minHeight, constraints.maxHeight)
    layout(width, height) {
      var x = 0
      for (p in shown) {
        p.placeRelative(x, (height - p.height) / 2)
        x += p.width + space
      }
    }
  }
}

/** One measurement of each slot. A labelled control or a group can be wider than two discs.
 * A standalone mark keeps its space before the trailing action expands. Text and stacked
 * portraits use the space both sides leave. All three are placed in the same pass. */
@Composable @androidx.compose.ui.UiComposable
private fun CentredToolbarRow(
  leading: @Composable () -> Unit,
  trailing: @Composable () -> Unit,
  stacked: Boolean,
  hasLeading: Boolean,
  hasTrailing: Boolean,
  markOnly: Boolean,
  title: @Composable () -> Unit,
) {
  val m = ChromeMetrics
  val minEnd = if (markOnly && hasTrailing) m.topToolbarEnd + m.control else 0.dp
  Layout(content = {
    Box(Modifier.padding(start = m.topToolbarStart)) { leading() }
    Box(Modifier.padding(end = m.topToolbarEnd)) { trailing() }
    title()
  }) { children, constraints ->
    val loose = constraints.copy(minWidth = 0, minHeight = 0)
    val gap = (if (markOnly) m.topToolbarStart else m.topToolbarGap).roundToPx()
    val start = children[0].measure(loose)
    val startRoom = start.width + if (hasLeading) gap else 0
    val endGap = if (hasTrailing) gap else 0
    // Keep at least one full action. A centred mark reserves both its width and the
    // gap on either side. An ordinary title can still move or ellipsize for actions.
    fun measureCentre(maxWidth: Int) = children[2].measure(loose.copy(maxWidth = maxWidth))
    val mark = if (markOnly && constraints.hasBoundedWidth) {
      measureCentre((loose.maxWidth - startRoom - minEnd.roundToPx() - endGap).coerceAtLeast(0))
    } else null
    val endConstraints = if (mark != null) {
      val rest = loose.maxWidth - mark.width
      val centred = maxOf(rest / 2 - endGap, minEnd.roundToPx())
      loose.copy(maxWidth = minOf(centred, rest - startRoom - endGap).coerceAtLeast(0))
    } else loose.offset(horizontal = -start.width)
    val end = children[1].measure(endConstraints)
    val endRoom = end.width + endGap
    val room = ToolbarTitleRoom(loose.maxWidth, startRoom, endRoom)
    val centre = mark ?: measureCentre(room.width)
    val width = constraints.fillWidth(startRoom + centre.width + endRoom)
    val height = maxOf(start.height, centre.height, end.height).coerceIn(constraints.minHeight, constraints.maxHeight)
    val x = if (constraints.hasBoundedWidth) room.position(centre.width) else startRoom
    layout(width, height) {
      start.placeRelative(0, (height - start.height) / 2)
      end.placeRelative(width - end.width, (height - end.height) / 2)
      centre.placeRelative(x, if (stacked) 0 else (height - centre.height) / 2)
    }
  }
}

/**
 * A top toolbar's title block (`TopToolbarBase`'s `titleBlock`): the label in `headline-medium` and the app's
 * [visual] (an avatar, a cluster of them) beside it or, stacked, above it. A capsule is a glass island 24 round
 * around the label; under a centred stacked visual it rises over the visual's foot by an eighth of the visual's
 * height (12 at most), the label held clear of that overlap by the capsule's own padding.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun ToolbarIdentity(
  title: String?,
  visual: (@Composable () -> Unit)?,
  layout: TitleLayout,
  appearance: TitleAppearance,
  centred: Boolean,
  subtitle: (() -> String?)? = null,
  subtitleView: (@Composable () -> Unit)? = null,
  weight: FontWeight? = null,
  titleHeading: Boolean = true,
) {
  val m = ChromeMetrics
  val stacked = layout == TitleLayout.stacked && visual != null
  val capsule = appearance == TitleAppearance.capsule
  val overlapping = stacked && centred && capsule
  val control = m.control
  val twoLines = subtitle != null || subtitleView != null
  val compactPadding = adaptiveTouch && twoLines && !stacked
  // The visual's height in px, written as it is measured: the column measures it before the capsule, which reads it as it is laid out, so the
  // capsule's rise over the visual's foot is right in the first frame (read while composing, it came a frame late and the title grew by it).
  val visualHeight = remember { androidx.compose.runtime.mutableIntStateOf(0) }
  RecomposeProbe.hit("ToolbarIdentity")
  val overlapPx: androidx.compose.ui.unit.Density.() -> Int = {
    minOf(12.dp.roundToPx(), ((if (visualHeight.intValue > 0) visualHeight.intValue.toFloat() else control.toPx()) / 8f).roundToInt())
  }
  val label: @Composable () -> Unit = {
    if (title != null) {
      BasicText(
        title,
        style = when {
          !adaptiveTouch -> Font.headlineMedium.copy(color = Colors.foreground, fontFamily = BloomFonts.display())
          capsule || twoLines || visual != null ->
            Font.headlineSemibold.copy(color = Colors.foreground, fontSize = 17.sp, fontFamily = BloomFonts.sans())
          else -> Font.title2Semibold.copy(color = Colors.foreground, fontFamily = BloomFonts.sans())
        }.let { if (weight != null) it.copy(fontWeight = weight) else it },
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier.titleHeading(titleHeading),
      )
    }
  }
  // The name over the line under it (a status, a @handle): one block, so the capsule is round both. The line reads its own text, so a change in it
  // recomposes the line and nothing else of the bar.
  val lines: @Composable () -> Unit = {
    if (subtitle == null && subtitleView == null) {
      label()
    } else {
      Column(horizontalAlignment = if (centred) Alignment.CenterHorizontally else Alignment.Start) {
        label()
        TitleSubtitle(subtitle, subtitleView)
      }
    }
  }
  val named: @Composable () -> Unit = {
    when {
      title == null && subtitle == null && subtitleView == null -> Unit
      capsule -> Box(
        Modifier
          .then(if (overlapping) Modifier.layout { measurable, constraints ->
            val placeable = measurable.measure(constraints)
            layout(placeable.width, (placeable.height - overlapPx()).coerceAtLeast(0)) { placeable.place(0, 0) }
          } else Modifier)
          // Match .bl-top-toolbar-title-text.bl-glass on the web. Only the text
          // capsule uses the overlay veil. The band around it remains transparent.
          .bloomGlass(
            GlassValue.regular.tint(Colors.background.copy(alpha = if (LocalDark.current) GlassTokens.OverlayVeilDark else GlassTokens.OverlayVeilLight)),
            24.dp,
          )
          .heightIn(min = if (overlapping) 40.dp else if (stacked) 0.dp else m.control)
          // Over the visual's foot, the label is held clear of the rise by as much (read as it is laid out, as the rise is).
          .then(if (overlapping) Modifier.layout { measurable, constraints ->
            val rise = overlapPx()
            val placeable = measurable.measure(constraints.offset(vertical = -rise))
            layout(placeable.width, placeable.height + rise) { placeable.place(0, rise) }
          } else Modifier)
          .padding(
            start = if (overlapping) 13.dp else if (stacked) 10.dp else 14.dp,
            end = if (overlapping) 13.dp else if (stacked) 10.dp else 14.dp,
            top = if (overlapping || compactPadding) 0.dp else if (stacked) 4.dp else 6.dp,
            bottom = if (compactPadding) 0.dp else if (overlapping) 6.dp else if (stacked) 4.dp else 6.dp,
          ),
        contentAlignment = Alignment.Center,
      ) { lines() }
      else -> lines()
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
          .layout { measurable, constraints ->
            val placeable = measurable.measure(constraints)
            if (visualHeight.intValue != placeable.height) visualHeight.intValue = placeable.height
            layout(placeable.width, placeable.height) { placeable.place(0, 0) }
          }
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

/**
 * The line under a title's name (`.subtitle(…)`): the kit's body-2 in the secondary text (13 on 18) of a status ("Thinking…") or a handle,
 * centred under the name. [text] is
 * read here, in the line's own scope, so only the line recomposes when it changes; none removes the line, which grows in and out in height
 * with a fade (the draw layer's alpha and the size of a node a line tall), the last text staying in place while it leaves. A view in its place
 * ([view]) is drawn as it is. The line is a polite live region: a screen reader says a change of status without taking the user's place.
 */
@Composable @androidx.compose.ui.UiComposable
private fun TitleSubtitle(text: (() -> String?)?, view: (@Composable () -> Unit)?) {
  if (view != null) {
    view()
    return
  }
  val value = text?.invoke()
  val kept = remember { mutableStateOf(value ?: "") }
  if (value != null && kept.value != value) kept.value = value
  AnimatedVisibility(
    visible = value != null,
    enter = fadeIn(tween(160)) + expandVertically(tween(160)),
    exit = fadeOut(tween(160)) + shrinkVertically(tween(160)),
  ) {
    BasicText(
      kept.value,
      style = Font.body2.copy(color = Colors.muted, fontFamily = BloomFonts.sans()),
      maxLines = 1,
      overflow = TextOverflow.Ellipsis,
      modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
  }
}

/**
 * How a toolbar control, a title that is a button and a `NavigationLink` look while they are pressed: a small scale and dimming, drawn in the layer
 * (the state is read there, so a press recomposes nothing).
 */
internal fun Modifier.pressedLook(pressed: () -> Boolean): Modifier = graphicsLayer {
  val down = pressed()
  val scale = if (down) 0.96f else 1f
  scaleX = scale
  scaleY = scale
  alpha = if (down) 0.85f else 1f
}

/**
 * `.titleAction { … }`: the whole title (its visual, its capsule and its label) is one button, at least 44 dp each way (the toolbar's
 * own buttons' size), a press shown as the toolbar's buttons show theirs (a small scale and dimming while the finger is down), announced
 * as a button named by [label] (the title by default). One node, so the status line under the name (a polite live region of its own when the
 * title is not a button) is the button's state: a change of it is said.
 */
@Composable @androidx.compose.ui.UiComposable
private fun Modifier.titlePress(label: String, status: (() -> String?)?, onPress: () -> Unit): Modifier {
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  return this
    .sizeIn(minWidth = ChromeMetrics.control, minHeight = ChromeMetrics.control)
    .pressedLook { pressed }
    .clickable(interactionSource = source, indication = null, onClick = onPress)
    // One node: the label and a button's role, over what is inside it (the visual and the text are not read again).
    .clearAndSetSemantics {
      if (label.isNotEmpty()) contentDescription = label
      role = Role.Button
      if (status != null) {
        // Read when the semantics are, not when the bar composes.
        status()?.let { stateDescription = it }
        liveRegion = LiveRegionMode.Polite
      }
    }
}

/** A top toolbar's icon control: a 44 circle of glass with its glyph (Bloom's `Button iconOnly`). */
@Composable @androidx.compose.ui.UiComposable
fun TopToolbarIconButton(icon: IconData, label: String, onPress: () -> Unit) =
  TopToolbarIconButton(icon, label, true, onPress)

@Composable @androidx.compose.ui.UiComposable
internal fun TopToolbarIconButton(icon: IconData, label: String, enabled: Boolean, onPress: () -> Unit) {
  // Bloom's Button (ADR 0015): a round glass icon button (a toolbar's or a group's control: its island, or its segment); a disabled one
  // takes no press.
  Button(
    content = { Icon(icon) },
    onPress = onPress,
    disabled = !enabled,
    style = ButtonStyle.glass,
    shape = ButtonShape.circle,
    iconOnly = true,
    label = label,
    modifier = if (LocalBottomToolbarSearchControls.current) Modifier.size(Space._36) else Modifier,
  )
}

/** The bottom toolbar arranges controls while ScreenChrome owns keyboard and safe-area placement. */
@Composable @androidx.compose.ui.UiComposable
fun BottomToolbar(
  presentation: TopToolbarPresentation = TopToolbarPresentation.bar,
  actions: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit = {},
) {
  val floating = presentation == TopToolbarPresentation.floating
  CompositionLocalProvider(
    LocalTopToolbarControls provides floating,
    LocalFloatingBottomToolbarInput provides floating,
    LocalBloomButtonStyle provides (if (floating) ButtonStyle.glass else LocalBloomButtonStyle.current),
  ) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ChromeMetrics.topToolbarGap), verticalAlignment = Alignment.CenterVertically) {
      content()
      if (actions != null) {
        Spacer(Modifier.weight(1f))
        CompositionLocalProvider(LocalToolbarActions provides floating) { actions() }
      }
    }
  }
}

/**
 * `ButtonGroup { … }`: Bloom's `Button.Group`, buttons side by side on one island of glass, a hairline between them. It only arranges:
 * each button is the [ChromeButton] it is alone, at the control size where the group stands ([chromeControl]), and the island is exactly
 * that high, so a group of one is the button alone. Separated buttons use their own surfaces at the same size.
 */
@Composable @androidx.compose.ui.UiComposable
fun ButtonGroup(
  modifier: Modifier = Modifier,
  size: ControlSize? = null,
  separated: Boolean = false,
  dividers: Boolean = true,
  distribute: Boolean = false,
  content: @Composable () -> Unit,
) {
  val surface = if (separated) null else remember { MenuSurface() }
  val modifier = surface?.attach(modifier) ?: modifier
  CompositionLocalProvider(
    LocalMenuSurface provides surface,
    LocalBloomControlSize provides (size ?: LocalBloomControlSize.current),
    LocalButtonGroup provides !separated,
    LocalSeparatedButtonGroup provides separated,
    LocalToolbarActions provides false,
  ) {
    val island = if (separated) modifier.height(chromeControl) else modifier.height(chromeControl).bloomGlass(GlassValue.regular)
    if (distribute && !separated) {
      // Preserve the parent's exact width. A Row would offer the layout only a maximum.
      GroupSegments(content, island, distribute = true)
    } else {
      Row(
        island,
        horizontalArrangement = Arrangement.spacedBy(if (separated) ChromeMetrics.topToolbarGap else 0.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        if (separated || !dividers) content() else GroupSegments(content)
      }
    }
  }
}

/** The group's segments, a hairline between each two (Bloom's `dividers`), 60% of the group's height. */
@Composable @androidx.compose.ui.UiComposable
private fun GroupSegments(
  content: @Composable () -> Unit,
  modifier: Modifier = Modifier,
  distribute: Boolean = false,
) {
  val line = Colors.foreground.copy(alpha = if (LocalDark.current) 0.2f else 0.14f)
  val cuts = remember { mutableListOf<Int>() }
  Layout(
    content,
    modifier.drawBehind {
      val h = size.height * 0.6f
      val top = (size.height - h) / 2f
      for (x in cuts) drawRect(line, topLeft = Offset(x.toFloat(), top), size = Size(1.dp.toPx(), h))
    },
  ) { measurables, constraints ->
    val loose = constraints.copy(minWidth = 0)
    val divider = 1.dp.roundToPx()
    val gaps = divider * (measurables.size - 1).coerceAtLeast(0)
    val placeables = if (distribute && constraints.hasBoundedWidth && measurables.isNotEmpty()) {
      // Share the remainder *after* the natural labels. Long option names can use their
      // space, and every pixel of the island belongs to a hit target or a divider.
      val widths = measurables.map { it.maxIntrinsicWidth(constraints.maxHeight) }
      val natural = widths.sum()
      val room = (natural + gaps).coerceIn(constraints.minWidth, constraints.maxWidth) - gaps
      var extra = room - natural
      var remaining = room.coerceAtLeast(0)
      measurables.mapIndexed { i, item ->
        val count = measurables.size - i
        val share = extra / count
        val width = if (count == 1) remaining else (widths[i] + share).coerceIn(0, remaining)
        remaining -= width
        extra -= width - widths[i]
        item.measure(loose.copy(minWidth = width, maxWidth = width))
      }
    } else if (constraints.hasBoundedWidth && measurables.any { ((it.parentData as? FlexItem)?.weight ?: 0f) > 0f }) {
      // Labels marked .grow() take the space left by fixed controls. Preserve the
      // controls' hit targets and measure each segment only once.
      val weights = measurables.map { (it.parentData as? FlexItem)?.weight ?: 0f }
      val fixed = measurables.mapIndexed { i, item -> if (weights[i] > 0f) null else item.measure(loose) }
      var room = (constraints.maxWidth - gaps - fixed.sumOf { it?.width ?: 0 }).coerceAtLeast(0)
      var weight = weights.sum()
      measurables.mapIndexed { i, item ->
        fixed[i] ?: run {
          val width = if (weight <= weights[i]) room else (room * weights[i] / weight).roundToInt().coerceIn(0, room)
          room -= width
          weight -= weights[i]
          item.measure(loose.copy(minWidth = width, maxWidth = width))
        }
      }
    } else measurables.map { it.measure(loose) }
    val width = placeables.sumOf { it.width } + gaps
    // The group's height (its Row's `height(chromeControl)`); an intrinsic query has none, and then the tallest segment's.
    val h = constraints.fillHeight(placeables.maxOfOrNull { it.height } ?: 0)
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
 * A button in a top toolbar or a group: the same button alone or grouped, its own island of glass alone and no body of its own in a group
 * (the island's glass is its body). It is [chromeControl] high: a glyph alone is a square of that side; with a label, 12 in from each side.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun ChromeButton(
  content: @Composable () -> Unit,
  onPress: (() -> Unit)?,
  modifier: Modifier = Modifier,
  pressed: Boolean? = null,
  decoration: (@Composable () -> Unit)? = null,
  badge: String? = null,
  joined: Boolean = false,
  iconOnly: Boolean = false,
  iconSize: IconSize? = null,
  disabled: Boolean = false,
  loading: Boolean = false,
  onLongPress: (() -> Unit)? = null,
) {
  val control = toolbarControl(joined)
  val grouped = LocalButtonGroup.current || joined
  // Pressed (`.pressed(on)`): the segment's selected paint, the muted fill under the group's glass
  // (Profile's poke, pixel-checked against React Native on the 8a).
  val on = pressed == true
  val state = if (pressed != null) Modifier.semantics { this.toggleableState = androidx.compose.ui.state.ToggleableState(on) } else Modifier
  val fill = if (on) Modifier.background(Colors.wash, androidx.compose.foundation.shape.CircleShape) else Modifier
  // Over media (`TopToolbarTone.onImage`) too: the glass and the theme's ink (there is no clear material, ADR 0015).
  val body = (if (grouped) modifier else modifier.bloomGlass(GlassValue.regular.interactive(!disabled && !loading))).then(fill).then(state)
  val glyph = iconSize?.dp ?: iconButtonGlyph(if (LocalTopToolbarControls.current) ButtonSize.regular else inheritedButtonSize)
  val ink = if (disabled) Colors.textTertiary else Colors.foreground
  Layout(
    content = {
      if (decoration != null) ButtonDecoration(Modifier, decoration)
      CompositionLocalProvider(
        LocalForeground provides ink,
        LocalToolbarActions provides false,
        LocalIconSize provides glyph,
        LocalLabelType provides (Font.lg to FontWeight.Medium),
      ) {
        // `.badge("HD")`: a few words over the glyph's top trailing corner (the DOM's `.bl-button-badge`), out of the layout.
        Box(contentAlignment = Alignment.Center) {
          Row(
            modifier = if (loading) Modifier.graphicsLayer { alpha = 0f } else Modifier,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) { content() }
          if (loading) BloomSpinner(glyph, ink)
          if (!badge.isNullOrEmpty()) ChromeBadge(badge, Modifier.align(Alignment.TopEnd).offset(x = 9.dp, y = (-7).dp))
        }
      }
    },
    modifier = body.bloomNodePress(onPress, onLongPress, enabled = !disabled && !loading, role = Role.Button)
      .then(if (disabled) Modifier.semantics { this.disabled() } else Modifier)
      .then(if (loading) Modifier.semantics { stateDescription = "busy" } else Modifier),
  ) { measurables, constraints ->
    val inner = measurables.last().measure(constraints.copy(minWidth = 0, minHeight = 0))
    val side = control.roundToPx()
    val pad = 12.dp.roundToPx()
    // A glyph alone (no wider than a glyph and its room) sits in a square.
    val natural = if (iconOnly || inner.width <= 24.dp.roundToPx()) side else inner.width + pad * 2
    val width = natural.coerceIn(constraints.minWidth, constraints.maxWidth)
    val light = if (decoration == null) null else measurables.first().measure(androidx.compose.ui.unit.Constraints.fixed(width, side))
    layout(width, side) {
      light?.place(0, 0)
      inner.place((width - inner.width) / 2, (side - inner.height) / 2)
    }
  }
}

/** A badge on a toolbar control (`.badge("4K")`): the tint's capsule, 14 high, its words 9/700 (the DOM's `.bl-button-badge`). */
@Composable @androidx.compose.ui.UiComposable
internal fun ChromeBadge(text: String, modifier: Modifier = Modifier) {
  Box(
    modifier
      .height(14.dp)
      .widthIn(min = 14.dp)
      .background(Colors.primary, androidx.compose.foundation.shape.CircleShape)
      .padding(horizontal = 3.dp),
    contentAlignment = Alignment.Center,
  ) {
    BasicText(
      text,
      style = Font.caption1.copy(fontSize = 9.sp, lineHeight = 14.sp, fontWeight = FontWeight.Bold, color = Colors.onPrimary, letterSpacing = 0.18.sp, fontFamily = BloomFonts.sans()),
    )
  }
}

/**
 * A text in a `ButtonGroup`: a pill of words (a time, a count), 12 in from each side, the body's medium weight at 14, figures of one
 * width (the DOM's `.bl-button-group > .bl-text`).
 */
@Composable @androidx.compose.ui.UiComposable
fun GroupText(text: String, modifier: Modifier = Modifier) {
  BasicText(
    text,
    modifier.padding(horizontal = 12.dp),
    style = Font.body.copy(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium, color = Colors.foreground, fontFeatureSettings = "tnum", fontFamily = BloomFonts.sans()),
    maxLines = 1,
  )
}

/**
 * The type a control's label takes when its text names none (a top toolbar button's label: the size
 * rung `lg` at the medium weight, Bloom's floating `Button`, measured against React Native on the 8a).
 */
val LocalLabelType = staticCompositionLocalOf<Pair<androidx.compose.ui.text.TextStyle, FontWeight?>?> { null }

/**
 * The text traits a view hands the texts inside it ([BloomTextTraits]), each a `Text` that names none takes: a text of runs reads
 * its size and weight here (a plain text reads them from [LocalLabelType], beside a control's label type).
 */
data class TextTraits(
  val font: androidx.compose.ui.text.TextStyle? = null,
  val weight: FontWeight? = null,
  val leading: androidx.compose.ui.unit.TextUnit = androidx.compose.ui.unit.TextUnit.Unspecified,
  val tracking: Double? = null,
  val trackingPoints: Double? = null,
)

val LocalTextTraits = staticCompositionLocalOf { TextTraits() }

/**
 * `.font(…)`, `.weight(…)`, `.leading(…)` and `.tracking(…)` on a view that draws no text of its own (a stack, a view of the app):
 * every `Text` inside that names none takes them, the nearest set winning, as the DOM's inherited `font` and `letter-spacing`.
 * The size and weight are [LocalLabelType]'s, which a control's label sets nearer still (a button's label keeps its own type).
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomTextTraits(
  font: androidx.compose.ui.text.TextStyle? = null,
  weight: FontWeight? = null,
  leading: androidx.compose.ui.unit.TextUnit = androidx.compose.ui.unit.TextUnit.Unspecified,
  tracking: Double? = null,
  trackingPoints: Double? = null,
  content: @Composable () -> Unit,
) {
  val label = LocalLabelType.current
  val type = if (font == null && weight == null) label else (font ?: label?.first ?: Font.body) to (weight ?: label?.second)
  val outer = LocalTextTraits.current
  val spaced = tracking != null || trackingPoints != null
  CompositionLocalProvider(
    LocalLabelType provides type,
    LocalTextTraits provides TextTraits(
      font = font ?: outer.font,
      weight = weight ?: outer.weight,
      leading = if (leading != androidx.compose.ui.unit.TextUnit.Unspecified) leading else outer.leading,
      tracking = if (spaced) tracking else outer.tracking,
      trackingPoints = if (spaced) trackingPoints else outer.trackingPoints,
    ),
    content = content,
  )
}

/** The size a top toolbar's glyph is drawn at (an `Icon` in a top toolbar control). */
internal val LocalIconSize = staticCompositionLocalOf<Dp?> { null }

/**
 * A screen's floating chrome ([ScreenChromeBody]) and its `.underlay(…)`: a layer behind the whole screen, the system bars' room
 * included. A screen the navigation stack draws leaves the bars' room clear around its content, so its underlay is handed up
 * to the stack's screen ([LocalScreenUnderlay]), which draws it across the whole window under the padding; with none there
 * (the app's root view) the chrome draws it in a box of the whole window around its own padded body.
 */
@Composable @androidx.compose.ui.UiComposable
fun ScreenChrome(
  topToolbar: (@Composable () -> Unit)?,
  ownScreen: Boolean = false,
  background: Color? = null,
  bottomToolbar: (@Composable () -> Unit)? = null,
  // `.bottomToolbar(mode)`: what the screen asks of the app's one toolbar (§10), told to its route's request.
  bottomToolbarMode: BottomToolbarMode? = null,
  // `.bottomToolbar(view, { tabs: true })`: the app's tabs stay under the screen's own bar; without it the bar takes their place.
  bottomToolbarTabs: Boolean = false,
  topToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarKeyboard: BottomToolbarKeyboard = BottomToolbarKeyboard.hide,
  // `keyboardGap`: with `follow`, the room (dp) the bar keeps between itself and the keyboard.
  bottomToolbarKeyboardGap: Number = 8,
  bottomToolbarScrollEdge: ScrollEdge = ScrollEdge.auto,
  bottomToolbarFoot: ChromeFoot = ChromeFoot.inset,
  underlay: (@Composable () -> Unit)? = null,
  // `.navigationBarBackButtonHidden(…)` on the screen's root: no top toolbar within the screen draws the stack's Back.
  backHidden: Boolean = false,
  modifier: Modifier = Modifier,
  // `TopToolbar(…).safeArea(true)`: the bar pads by the device's safe area wherever the screen is (a full-screen sheet, which is under the status
  // bar): it is drawn below the status bar and the content starts below it.
  topToolbarSafeArea: Boolean? = null,
  boundedCanvas: Boolean = false,
  content: @Composable () -> Unit,
) {
  val hide = backHidden || LocalBackHidden.current
  val reaching: @Composable () -> Unit = {
    CompositionLocalProvider(LocalBackHidden provides hide, content = content)
  }
  val host = LocalScreenUnderlay.current
  if (underlay != null && host != null) {
    val latest by androidx.compose.runtime.rememberUpdatedState(underlay)
    androidx.compose.runtime.DisposableEffect(host) {
      host.value = { latest() }
      onDispose { host.value = null }
    }
  }
  ScreenChromeBody(
    topToolbar = topToolbar, ownScreen = ownScreen, background = background, bottomToolbar = bottomToolbar,
    bottomToolbarMode = bottomToolbarMode, bottomToolbarTabs = bottomToolbarTabs, topToolbarPlacement = topToolbarPlacement,
    bottomToolbarPlacement = bottomToolbarPlacement, bottomToolbarKeyboard = bottomToolbarKeyboard,
    bottomToolbarKeyboardGap = bottomToolbarKeyboardGap, bottomToolbarScrollEdge = bottomToolbarScrollEdge,
    bottomToolbarFoot = bottomToolbarFoot, topToolbarSafeArea = topToolbarSafeArea, boundedCanvas = boundedCanvas,
    localUnderlay = if (host == null) underlay else null, modifier = modifier, content = reaching,
  )
}

/**
 * A screen's floating chrome: its content edge to edge, the top toolbar over its top, and the room the
 * top toolbar covers added to the insets in scope, so the content's scroll starts below it. `bottomToolbar`:
 * the screen's own bar at its foot, over the content, its measured height added to the bottom
 * inset; it takes the place of the app's tabs, which stay under it with `bottomToolbarTabs`. `bottomToolbarMode`: the mode the screen asks
 * of the app's one toolbar.
 * `topToolbarPlacement = overlay`: the content's first view starts under the top toolbar ([ChromeInsets.underlay]).
 */
@Composable @androidx.compose.ui.UiComposable
private fun ScreenChromeBody(
  topToolbar: (@Composable () -> Unit)?,
  ownScreen: Boolean = false,
  background: Color? = null,
  bottomToolbar: (@Composable () -> Unit)? = null,
  // `.bottomToolbar(mode)`: what the screen asks of the app's one toolbar (§10), told to its route's request.
  bottomToolbarMode: BottomToolbarMode? = null,
  // `.bottomToolbar(view, { tabs: true })`: the app's tabs stay under the screen's own bar; without it the bar takes their place.
  bottomToolbarTabs: Boolean = false,
  topToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarKeyboard: BottomToolbarKeyboard = BottomToolbarKeyboard.hide,
  bottomToolbarKeyboardGap: Number = 8,
  bottomToolbarScrollEdge: ScrollEdge = ScrollEdge.auto,
  bottomToolbarFoot: ChromeFoot = ChromeFoot.inset,
  topToolbarSafeArea: Boolean? = null,
  boundedCanvas: Boolean = false,
  localUnderlay: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  // A screen's root view gets a default top toolbar (a back button and, on the edge, its veil) and a thread, a profile or a sheet
  // within it may have a top toolbar of its own: that one speaks for the screen. The default is then not drawn (its back button
  // is the inner toolbar's, which a pushed screen has), because it is drawn over what is inside it and its edge fades whatever is in the
  // band: the inner toolbar's title, its buttons and the group of avatars that hangs below its row. What the default
  // toolbar reserves of room (the band the content starts below) is kept: only its drawing steps aside.
  val innerToolbar = remember { mutableStateOf(false) }
  val speaksForScreen = LocalInnerTopToolbar.current
  if (topToolbar != null && speaksForScreen != null) {
    androidx.compose.runtime.DisposableEffect(speaksForScreen) {
      speaksForScreen.value = true
      onDispose { speaksForScreen.value = false }
    }
  }
  // A chrome with no top toolbar of its own (a bottom toolbar around a thread) lets the one within it reach the chrome that has one.
  CompositionLocalProvider(LocalInnerTopToolbar provides (if (topToolbar != null) innerToolbar else speaksForScreen ?: innerToolbar)) {
    ScreenChromeLayers(
      topToolbar = topToolbar, drawsTopToolbar = !innerToolbar.value, ownScreen = ownScreen, background = background, bottomToolbar = bottomToolbar,
      bottomToolbarMode = bottomToolbarMode, bottomToolbarTabs = bottomToolbarTabs, topToolbarPlacement = topToolbarPlacement, bottomToolbarPlacement = bottomToolbarPlacement,
      bottomToolbarKeyboard = bottomToolbarKeyboard, bottomToolbarKeyboardGap = bottomToolbarKeyboardGap,
      bottomToolbarScrollEdge = bottomToolbarScrollEdge, bottomToolbarFoot = bottomToolbarFoot,
      topToolbarSafeArea = topToolbarSafeArea, boundedCanvas = boundedCanvas, localUnderlay = localUnderlay, modifier = modifier, content = content,
    )
  }
}

/**
 * Set by a screen's chrome whose root says `.navigationBarBackButtonHidden(true)`: the top toolbars within it (the screen's own, its default one
 * and one a view of the app draws) draw no Back of the stack's, as SwiftUI's modifier hides the navigation bar's whichever view draws it.
 */
internal val LocalBackHidden = staticCompositionLocalOf { false }

/**
 * `.rootToolbarLeading { view }`: what leads the top toolbar of every root screen within (a shell's menu button, BloomUI's `AppShell(menuButton: true)`), in
 * Back's place: a [TopToolbar] with no Back (the stack's root, a tab's page, a screen whose Back is hidden) and no sheet's close draws it first. A sheet and a
 * dialog reset it; `null` (`.rootToolbarLeading(none)`) takes it away within. The view says itself where it shows (`.when(.md)`: the window's width).
 */
val LocalRootToolbarLeading = staticCompositionLocalOf<(@Composable () -> Unit)?> { null }

/**
 * `.rootToolbarTrailing { view }`: what ends the top toolbar of every screen within, after its own actions (an app's notification bell), root and pushed
 * alike. A sheet and a dialog reset it (what is in them ends with their close); `null` (`.rootToolbarTrailing(none)`) takes it away within.
 */
val LocalRootToolbarTrailing = staticCompositionLocalOf<(@Composable () -> Unit)?> { null }

/** Set by a chrome for the screens within it: one with a top toolbar of its own tells it, and the outer chrome's default toolbar is not drawn. */
internal val LocalInnerTopToolbar = staticCompositionLocalOf<androidx.compose.runtime.MutableState<Boolean>?> { null }

@Composable @androidx.compose.ui.UiComposable
private fun ScreenChromeLayers(
  topToolbar: (@Composable () -> Unit)?,
  drawsTopToolbar: Boolean,
  ownScreen: Boolean = false,
  background: Color? = null,
  bottomToolbar: (@Composable () -> Unit)? = null,
  // `.bottomToolbar(mode)`: what the screen asks of the app's one toolbar (§10), told to its route's request.
  bottomToolbarMode: BottomToolbarMode? = null,
  // `.bottomToolbar(view, { tabs: true })`: the app's tabs stay under the screen's own bar; without it the bar takes their place.
  bottomToolbarTabs: Boolean = false,
  topToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarPlacement: ChromePlacement = ChromePlacement.inset,
  bottomToolbarKeyboard: BottomToolbarKeyboard = BottomToolbarKeyboard.hide,
  // `keyboardGap`: with `follow`, the room (dp) the bar keeps between itself and the keyboard.
  bottomToolbarKeyboardGap: Number = 8,
  bottomToolbarScrollEdge: ScrollEdge = ScrollEdge.auto,
  bottomToolbarFoot: ChromeFoot = ChromeFoot.inset,
  topToolbarSafeArea: Boolean? = null,
  boundedCanvas: Boolean = false,
  localUnderlay: (@Composable () -> Unit)? = null,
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
  // The screen's claim on the app's toolbar (§10): its mode, or its own bar in the tabs' place (over them with `bottomToolbarTabs`), told to
  // its route as it composes, so the toolbar takes it in the screen's first frame.
  // Its own bar steps aside while a screen inside it declares `.hidden` (a full-screen route inside an app's foot bar).
  val barAside = ClaimBottomToolbar(bottomToolbarMode, ownBar = bottomToolbar != null, keepsTabs = bottomToolbarTabs)
  // `.screenBackground(…)`: the screen's own fill, behind its top toolbar and content (a reel's black).
  val filled = if (background != null) modifier.background(background) else modifier
  val safeTop = WindowInsets.statusBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)
  // A screen with a top toolbar draws its content from the window's top, under the status bar, as the web's
  // page runs under its chrome: the stack's screen leaves the status bar to it, the first row starts
  // below it ([ChromeInsets.status]) unless it is an overlay and the top toolbar sits below it.
  val edge = LocalScreenEdge.current
  val outer = LocalChromeInsets.current
  val drawnTopToolbar = if (drawsTopToolbar) topToolbar else null
  // A bounded canvas has no screen scroll. Its children may scroll within it,
  // but cannot spend the same top inset again or slide behind the controls.
  val separateHeader = boundedCanvas && drawnTopToolbar != null && topToolbarPlacement == ChromePlacement.inset
  val ownsTop = topToolbar != null && !ownScreen && edge != null
  val behindStatus = ownsTop && topToolbarSafeArea != false
  // A toolbar that opts out still owns this edge. Otherwise the outer
  // bottom toolbar would pad the same inset a second time.
  ClaimScreenEdge(edge, ownsTop)
  // A screen within one that already draws under the status bar (its first rows are inset by it) leaves it alone.
  // A chrome with no top toolbar of its own (a bottom toolbar around a thread) leaves the status bar to the screen within it
  // that declares one: that screen's content runs under the bar, and padding it here would clip the content at the inset.
  val withinDrawsBehind = topToolbar == null && edge?.claimed == true
  // A screen in a sheet: the sheet sits below the status bar and above the navigation bar and the keyboard, so the screen owes them nothing,
  // and it tells the sheet it is the host's screen (the sheet then pads nothing of its own, `Sheets.kt`).
  val inSheet = LocalSheetContent.current
  val screens = LocalSheetScreens.current
  if (inSheet && screens != null && (topToolbar != null || bottomToolbar != null)) {
    androidx.compose.runtime.DisposableEffect(screens) {
      screens.intValue++
      onDispose { screens.intValue-- }
    }
  }
  val screen = if (inSheet || ownScreen || topToolbarSafeArea == false || behindStatus || withinDrawsBehind || outer.status > 0.dp) filled else filled.windowInsetsPadding(safeTop)
  if ((topToolbar == null && bottomToolbar == null) || ownScreen) {
    Box(screen.screenViewport()) {
      // The canvas owns the window. A toolbar in a floating panel must
      // not clear its parent's edge-to-edge request.
      if (ownScreen) CompositionLocalProvider(LocalOwnScreen provides null) { content() }
      else content()
    }
    return
  }
  RecomposeProbe.hit("ScreenChromeBody")
  val density = androidx.compose.ui.platform.LocalDensity.current
  // The bottom toolbar's room from its top to the screen's foot (the app's bar under it, the navigation bar), in px. Written when the
  // toolbar is laid out and read only in layout and draw blocks (never while composing): a composer growing line by line, or the
  // keyboard rising under it frame by frame, moves the content's end without recomposing the screen.
  val panelFold = if (bottomToolbar != null) remember(density.density) { BarFold(density.density) } else null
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
  val showsBottomToolbar = bottomToolbar != null && !barAside && (keyboardPolicy != BottomToolbarKeyboard.hide || !keyboardUp)
  val overlaysBottomToolbar = showsBottomToolbar && bottomToolbarPlacement == ChromePlacement.overlay
  // The host of the toasts around the screen (`.toastHost()`) draws its stack above the bar: the bar's room, while it is shown.
  ClaimToastHostRoom { if (showsBottomToolbar) bottomToolbarRoom.intValue else 0 }
  val bottomSystem = if (inSheet) WindowInsets(0, 0, 0, 0) else WindowInsets.navigationBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Bottom)
  val bottomToolbarInsets = if (keyboardPolicy == BottomToolbarKeyboard.follow && !inSheet) bottomSystem.union(ime) else bottomSystem
  // The screen's top chrome stack (ADR 0020): its toolbar, the scrollers that can be its page, the rows they pin under the toolbar and a pull's
  // stretch. The toolbar reads its fill, edge and dock from it, nothing else. Measured by its tab alone while the screen itself is out of sight.
  val scroll = remember { ChromeStack() }
  scroll.screenShown = LocalLayerVisible.current
  // The screen's room starts below the status bar (the stack's `Screen`): the top toolbar's band.
  // A pushed screen's band is lower and deeper (React Native's stack top toolbar): its sticky row docks there.
  val pushed = LocalPushedScreen.current
  val band = if (pushed) ChromeMetrics.pushedLift + ChromeMetrics.topToolbarBand + ChromeMetrics.pushedFoot else ChromeMetrics.topToolbarBand
  // `.safeArea(true)` on its toolbar: the bar is below the status bar wherever the screen is (a full-screen sheet's), as a screen behind it.
  val padsSafeArea = topToolbar != null && topToolbarSafeArea == true && !behindStatus
  val statusTop = if (behindStatus || padsSafeArea) WindowInsets.statusBars.union(WindowInsets.displayCutout).exclude(LocalAppConsumedInsets.current).asPaddingValues().calculateTopPadding() else 0.dp
  // A `content` top toolbar (`.presentation(.content)`) tells the room its own view measured: that is its band.
  val contentBand = remember { mutableStateOf(0.dp) }
  // A top toolbar's accessory (`.accessory { … }`: a page's tabs) tells the room it measured under the band: the content starts below it too.
  val accessoryBand = remember { androidx.compose.runtime.mutableIntStateOf(0) }
  // A stacked title (a conversation's portrait over the name) tells the height it measures, in px.
  val titleBand = remember { androidx.compose.runtime.mutableIntStateOf(0) }
  // In a sheet, the screen's top toolbar takes the sheet's grabber as the first row of its band (the grabber is the first member of the screen's
  // top chrome stack, ADR 0020): one chrome from the grabber's top to the toolbar's foot, one fill and one edge, the edge's fade at the foot and
  // never under the grabber. The sheet's own strip gives way in the same frame ([SheetGrabberSlot]); a screen with no toolbar leaves it to the sheet.
  val sheetGrabber = LocalSheetGrabber.current
  val toolbarGrabber = if (inSheet && sheetGrabber != null && drawnTopToolbar != null) sheetGrabber else null
  if (toolbarGrabber != null) {
    androidx.compose.runtime.SideEffect { toolbarGrabber.taken = true }
    androidx.compose.runtime.DisposableEffect(toolbarGrabber) { onDispose { toolbarGrabber.taken = false } }
  }
  val grabberRoom = toolbarGrabber?.strip ?: 0.dp
  val top = if (topToolbar != null) outer.top + statusTop + grabberRoom + (if (contentBand.value > 0.dp) contentBand.value else band) else outer.top
  // What the toolbar keeps below its band (its stacked title past the row, its accessory), in px: written as the toolbar is measured, which
  // the screen's layout does before it measures the content, and read by the content as it is laid out, so its first row rests under them
  // in its first frame. Under an overlaid toolbar the content rises under all of it, so it keeps none.
  val controlPx = with(density) { ChromeMetrics.control.roundToPx() }
  val outerReserve = outer.topReserve
  // A pull's stretch is part of the toolbar's foot (the stack's [ChromeStack.stretch]): the content's first row flows down with it, in the
  // frame the band grows, read as the content is laid out.
  val topReserve: (() -> Int)? = when {
    topToolbar == null -> outerReserve
    topToolbarPlacement == ChromePlacement.overlay -> remember(outerReserve, scroll) { { (outerReserve?.invoke() ?: 0) + scroll.stretchPx() } }
    else -> remember(controlPx, outerReserve, scroll) {
      { (outerReserve?.invoke() ?: 0) + topToolbarReserve(controlPx, titleBand.intValue, accessoryBand.intValue) + scroll.stretchPx() }
    }
  }
  // The toolbar's foot from the screen's top, for the stack's height.
  scroll.foot = remember(top, controlPx, density, scroll) {
    { with(density) { top.roundToPx() } + topToolbarReserve(controlPx, titleBand.intValue, accessoryBand.intValue) + scroll.stretchPx() }
  }
  // The edges are drawn to the toolbar's foot (read while composing: a picture, it follows a frame later).
  val drawnTop = top + with(density) { topToolbarReserve(controlPx, titleBand.intValue, accessoryBand.intValue).toDp() }
  // All optical chrome samples the same content layer. The content
  // itself never receives this reference, so glass cannot record itself recursively.
  // Whether the top toolbar says `soft` or `softToolbar`: the content fades into the page under it (`LocalSoftEdge`, set by the top toolbar).
  val softEdge = remember { mutableStateOf<ScrollEdge?>(null) }
  val topSoft = if (drawnTopToolbar != null) softEdge.value else null
  // The host owns the edge. A persistent gradient uses the same mask as an
  // automatic overlay. Only a deliberately inset row reserves a separate band.
  val bottomEdge = when {
    overlaysBottomToolbar && bottomToolbarScrollEdge == ScrollEdge.always -> ScrollEdge.soft
    bottomToolbarScrollEdge != ScrollEdge.auto -> bottomToolbarScrollEdge
    topSoft == ScrollEdge.softToolbar -> ScrollEdge.softToolbar
    overlaysBottomToolbar -> ScrollEdge.soft
    else -> ScrollEdge.auto
  }
  val followsIme = overlaysBottomToolbar && keyboardPolicy == BottomToolbarKeyboard.follow
  // Never less than the room at the foot of the room in scope (the app's toolbar under the screen, its live inset as it folds and morphs): an
  // overlay bottom toolbar that pads its own foot (`foot: "bleed"`, Mention's sign-in banner, empty while someone is signed in) is shorter than
  // the bar, and the content's foot fell under it. Read where the room is used, never while composing.
  val reserve = remember(clearancePx, outer, density) { { maxOf(bottomToolbarRoom.intValue, outer.footPx(density)) + clearancePx } }
  // The glass over the content (the islands', Android 13+, and the content's own, drawn by its host) samples the screen's content; the
  // toolbars' edges are plain gradients and read nothing.
  val backdrop = rememberScreenBackdrop(background)
  // Both edges, in the safe areas: the bottom's too when the bottom toolbar asks for `soft`, or the top's is `soft`.
  val bottomSoft = bottomEdge == ScrollEdge.soft ||
    (!showsBottomToolbar && (topSoft == ScrollEdge.soft || topSoft == ScrollEdge.softToolbar))
  val insetTop = if (behindStatus) WindowInsets.statusBars.union(WindowInsets.displayCutout).exclude(LocalAppConsumedInsets.current).asPaddingValues().calculateTopPadding() else null
  val insetBottom = bottomSystem.asPaddingValues().calculateBottomPadding()
  val reachesFoot = !(showsBottomToolbar && !overlaysBottomToolbar)
  // In a sheet there is no status bar to fade under: a `soft` edge fades the content under the toolbar's row, as `softToolbar` does (the web draws
  // its soft edge over the row too), so a conversation's text never stands under the sheet's title.
  val fadesUnderRow = topSoft == ScrollEdge.softToolbar || (topSoft == ScrollEdge.soft && inSheet && insetTop == null)
  val maskFrom = if (fadesUnderRow) (drawnTop - SOFT_EDGE_TOOLBAR).coerceAtLeast(0.dp) else 0.dp
  val maskTo = when {
    fadesUnderRow -> drawnTop
    topSoft == ScrollEdge.soft && insetTop != null -> insetTop + SOFT_EDGE_EXTENSION
    else -> null
  }
  // `softToolbar` at the bottom is the top's fade turned over: the content is whole at the bar's top edge and clear [SOFT_EDGE_TOOLBAR] into it
  // (the whole bar, when it is shorter), so the rows go behind the bar and its own controls sit over a clear field.
  val bottomSoftToolbar = showsBottomToolbar && overlaysBottomToolbar && bottomEdge == ScrollEdge.softToolbar
  // Read while composing only for a `softToolbar` foot, whose mask is sized by the bar (the room is a px state laid out by the bar).
  val bottomToolbarRoomDp = if (bottomSoftToolbar) with(density) { bottomToolbarRoom.intValue.toDp() } else 0.dp
  val bottomRamp = min(SOFT_EDGE_TOOLBAR, bottomToolbarRoomDp)
  val maskBottom = when {
    bottomSoftToolbar -> bottomRamp.coerceAtLeast(1.dp)
    bottomSoft && reachesFoot -> readingFoot(insetBottom)
    else -> null
  }
  // An inset panel's body is already below the toolbar. Only soften the
  // ends of that viewport, never a second status bar or navigation inset.
  val edgeMask = if (separateHeader && topSoft == ScrollEdge.soft) {
    Modifier.softEdges(null, 8.dp, null)
  } else {
    Modifier.softEdges(maskFrom, maskTo, maskBottom, if (bottomSoftToolbar) (bottomToolbarRoomDp - bottomRamp).coerceAtLeast(0.dp) else 0.dp)
  }
  // The screen's box, a Box's layout with one difference: the bottom toolbar is measured first and its room written before the content is
  // measured, in the same pass, so the content keeps clear of it from the first frame (a room told after layout reached the content a frame late).
  Layout(content = {
    CompositionLocalProvider(
      LocalSoftEdge provides softEdge,
      LocalTopToolbarPlacement provides topToolbarPlacement,
      LocalChromeInsets provides outer.copy(
        top = if (separateHeader) outer.top else top,
        // The inset bottom toolbar shortens the viewport. Overlay keeps it full height and reserves
        // enough at the scroll's end for the final message to clear the bottom toolbar.
        followBottomToolbar = followsIme,
        bottom = if (overlaysBottomToolbar || showsBottomToolbar) 0.dp else outer.bottom,
        reserve = if (overlaysBottomToolbar) reserve else if (showsBottomToolbar) null else outer.reserve,
        topReserve = if (separateHeader) outerReserve else topReserve,
        // Placement owns geometry. The overlay reaches the screen's top, including its own safe area,
        // while the toolbar slot and sticky rows still use the full inset. Leave ancestor room intact.
        underlay = if (topToolbarPlacement == ChromePlacement.overlay) top - outer.top else 0.dp,
        status = outer.status + statusTop,
      ),
      LocalScreenBackdrop provides null,
      LocalContentBackdrop provides backdrop,
      LocalChromeStack provides scroll,
      // A screen within this one never takes the sheet's grabber again.
      LocalSheetGrabber provides (if (toolbarGrabber != null) null else sheetGrabber),
      // The screen's content is shown in it until a tab narrows it ([TabContent]).
      LocalStackShown provides StackShownInScreen,
    ) {
      // One place for the content whatever the bottom toolbar does: it hides while the keyboard is up, and a content moved to
      // another branch was composed anew (its fields, their `.autoFocus()` and saved state, its lists' scroll). A search whose
      // keyboard was put away was drawn again as the banner came back, focused itself and raised the keyboard, which hid the banner.
      // Apply the fade inside the measured viewport. The full backdrop also
      // includes the reserved toolbar room, below the last visible row.
      val viewport = if (!reachesFoot) {
        Modifier.footPadding { reserve() }.softEdges(null, null, if (bottomEdge == ScrollEdge.soft) 8.dp else null)
      } else Modifier
      Box(Modifier.screenViewport().then(if (separateHeader) Modifier.clipToBounds() else Modifier)) {
        // Keep the fade inside the retained layer so glass sees the same soft edge as the rest of the screen.
        val layer = Modifier.screenViewport().recordScreenBackdrop(backdrop).then(edgeMask)
        Box(layer) {
          if (localUnderlay != null) ScreenUnderlay(localUnderlay)
          Box(Modifier.screenViewport().then(viewport)) { content() }
        }
        ContentGlassHost(backdrop, Modifier.matchParentSize())
      }
    }
    CompositionLocalProvider(LocalToolbarGrabber provides toolbarGrabber, LocalChromeStack provides scroll, LocalScreenBackdrop provides backdrop, LocalSoftEdge provides softEdge, LocalTopToolbarPlacement provides topToolbarPlacement, LocalTopToolbarContentHeight provides contentBand, LocalTopToolbarAccessoryHeight provides accessoryBand, LocalTopToolbarTitleHeight provides titleBand) {
      // In a slot of its own, measured before the content: what it measures (a stacked title, an accessory) is the content's room.
      if (drawnTopToolbar != null && (behindStatus || padsSafeArea)) {
        Box(Modifier.layoutId(TopToolbarSlot).windowInsetsPadding(WindowInsets.statusBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Top))) { drawnTopToolbar() }
      } else if (drawnTopToolbar != null) {
        Box(Modifier.layoutId(TopToolbarSlot)) { drawnTopToolbar() }
      }
    }
    if (showsBottomToolbar) {
      // At the foot of the room in scope: above the app's bar, or in its place.
      // Above the navigation bar where nothing below has kept it clear (a tab page; a pushed screen's
      // layer already has): React Native's main panel ends above it, and the banner pads its own foot.
      Box(Modifier.layoutId(BottomToolbarSlot).fillMaxWidth()) {
        Box(
          Modifier.fillMaxWidth()
            .onFocusChanged { typingInBottomToolbar = it.hasFocus }
            // The room under the bar is the largest of the system's, the keyboard's (while it follows) and the app's own toolbar under the
            // screen (the room in scope's foot, read as it is laid out: it follows the toolbar's fold and morph in the same frame): one
            // continuous value, so the bar rides the keyboard down to the foot of the tab bar and stops there, instead of dropping through
            // the tab bar when the keyboard leaves and jumping back above it.
            .then(if (bottomToolbarFoot == ChromeFoot.bleed) Modifier else Modifier.windowInsetsPadding(bottomToolbarInsets).footPadding {
              (outer.footPx(this) - bottomToolbarInsets.getBottom(this)).coerceAtLeast(0)
            })
            // Riding the keyboard, a gap of its own (Apple's and ChatGPT's composers do not touch it): it grows from nothing as the
            // keyboard rises past the app's bar and shrinks to nothing as it goes back, with no step when it leaves.
            .then(if (keyboardPolicy == BottomToolbarKeyboard.follow) Modifier.layout { measurable, constraints ->
              val placeable = measurable.measure(constraints)
              val floor = outer.footPx(this)
              val room = (ime.getBottom(this) - floor).coerceAtLeast(0)
              val extra = minOf(bottomToolbarKeyboardGap.toFloat().dp.roundToPx(), room)
              layout(placeable.width, placeable.height + extra) { placeable.placeRelative(0, 0) }
            } else Modifier),
        ) {
          CompositionLocalProvider(LocalScreenBackdrop provides backdrop, LocalPanelBarFold provides panelFold) { bottomToolbar() }
        }
      }
    }
  }, modifier = screen.screenViewport().then(if (panelFold == null) Modifier else Modifier.nestedScroll(panelFold))) { measurables, constraints ->
    val loose = constraints.copy(minWidth = 0, minHeight = 0)
    val bar = measurables.firstOrNull { it.layoutId == BottomToolbarSlot }?.measure(loose)
    if (bar != null && bottomToolbarRoom.intValue != bar.height) bottomToolbarRoom.intValue = bar.height
    // The top toolbar before the content too: its stacked title and its accessory write their room as they are measured.
    val head = measurables.firstOrNull { it.layoutId == TopToolbarSlot }?.measure(loose)
    val origin = if (separateHeader) head?.height ?: 0 else 0
    val viewport = if (origin > 0) loose.offset(vertical = -origin) else loose
    val placeables = measurables.map {
      when (it.layoutId) {
        BottomToolbarSlot -> bar!!
        TopToolbarSlot -> head!!
        else -> it.measure(viewport)
      }
    }
    val width = maxOf(constraints.minWidth, placeables.maxOfOrNull { it.width } ?: 0)
    val height = constraints.constrainHeight(placeables.maxOfOrNull {
      if (it === head || it === bar) it.height else origin + it.height
    } ?: 0)
    layout(width, height) {
      // In the order written (the content, the top toolbar, the bottom toolbar over both).
      for (p in placeables) when {
        p === bar -> p.place((width - p.width) / 2, height - p.height)
        p === head -> p.placeRelative(0, 0)
        else -> p.placeRelative(0, origin)
      }
    }
  }
}

/** The layout id of a screen's bottom toolbar in its box ([ScreenChromeLayers]): measured before the content it keeps clear. */
private object BottomToolbarSlot

/** The layout id of a screen's top toolbar in its box: measured before the content, which keeps clear of what it measured. */
private object TopToolbarSlot

/**
 * `.underlay(…)`: a layer behind the whole screen, its toolbars included, that is read as a picture (a wallpaper): it is in no
 * accessibility tree.
 */
/** The underlay the screen in scope draws behind its padded content (set by the chrome, read by the stack's [Screen]). */
internal val LocalScreenUnderlay = androidx.compose.runtime.staticCompositionLocalOf<androidx.compose.runtime.MutableState<(@Composable () -> Unit)?>?> { null }

@Composable @androidx.compose.ui.UiComposable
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
@Composable @androidx.compose.ui.UiComposable
fun Icon(name: String, size: IconSize? = null, foreground: Color? = null, modifier: Modifier = Modifier, label: String? = null) =
  Icon(AppGlyphs.named(name), size, foreground, modifier, label)

/** The agent's likeness, painted (see [agentAvatar]). */
@Composable @androidx.compose.ui.UiComposable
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

/** Only the visible screen can set window contrast. A split panel cannot
 * recolor its siblings' status strip, and a covered screen never restores
 * its local scheme over the current app theme. */
@Composable @androidx.compose.ui.UiComposable
internal fun StatusBarOverMedia(onImage: Boolean, overVideo: Boolean): Modifier {
  if (!onImage || !LocalBackInFront.current) return Modifier
  val bars = LocalSystemBars.current ?: return Modifier
  val view = androidx.compose.ui.platform.LocalView.current
  val windowWidth = androidx.compose.ui.platform.LocalWindowInfo.current.containerSize.width
  val width = remember { androidx.compose.runtime.mutableIntStateOf(0) }
  if (windowWidth > 0 && width.intValue >= windowWidth) {
    val owner = remember { Any() }
    val stack = LocalChromeStack.current
    val density = LocalDensity.current
    // The cover has a dark top scrim. As the surface replaces it, only the contrast
    // crossover needs composition. The continuous gradient remains a draw-layer read.
    val cover by remember(stack, density) {
      androidx.compose.runtime.derivedStateOf {
        val paint = stack?.state(density)
        paint != null && (1f - paint.edge) * (1f - paint.fill) > .5f
      }
    }
    val dark = overVideo || LocalDark.current || (LocalTopToolbarPlacement.current == ChromePlacement.overlay && cover)
    androidx.compose.runtime.DisposableEffect(bars, view) {
      onDispose { bars.status(owner, view, null) }
    }
    androidx.compose.runtime.SideEffect { bars.status(owner, view, dark) }
  }
  return Modifier.onSizeChanged { width.intValue = it.width }
}
