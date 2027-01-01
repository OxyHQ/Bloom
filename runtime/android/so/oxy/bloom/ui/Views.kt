// BloomUI's views for the kotlin-compose backend (ADR 0003): Bloom's nodes drawn with Compose
// Foundation (no Material), under Bloom's names and parameter names, so emitted code reads
// like the `.bloom` it came from.
package so.oxy.bloom.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.lazy.LazyListPrefetchStrategy
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.runtime.rememberUpdatedState
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.composed
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.Modifier
import androidx.compose.ui.zIndex
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.layout.layout
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.asComposePath
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.platform.LocalDensity
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.Identifiable

/** Text traits a stack hands its children (Bloom's inherited `foreground`). */
val LocalForeground = staticCompositionLocalOf<Color?> { null }

/** The inherited foreground, or the theme's. */
val currentForeground: Color
  @Composable get() = LocalForeground.current ?: Colors.foreground

// ---- layout ---------------------------------------------------------------------------

/**
 * `.justify(…)` on a stack: where its children sit along it when it has room to spare, as CSS's
 * `justify-content` places them beside the `gap` (`between`, `around` and `evenly` add to it).
 */
enum class Justify { start, center, end, between, around, evenly }

/** The room before the first child and the room added between children, for [free] to spare. */
internal fun justifySpread(justify: Justify, free: Float, count: Int): Pair<Float, Float> {
  if (free <= 0f || count == 0) return 0f to 0f
  return when (justify) {
    Justify.start -> 0f to 0f
    Justify.center -> free / 2f to 0f
    Justify.end -> free to 0f
    // One child: at the start, as `space-between` places it.
    Justify.between -> 0f to if (count > 1) free / (count - 1) else 0f
    Justify.around -> free / count / 2f to free / count
    Justify.evenly -> free / (count + 1) to free / (count + 1)
  }
}

/**
 * A wrapping stack's `.justify(…)` on each of its lines, beside the gap, as Yoga places a
 * `flexWrap: 'wrap'` stack's lines with `justifyContent` (`end` puts a full-width row's one line
 * against its trailing edge). The gap is [spacing], which FlowColumn also breaks lines by ([FlexWrapRow] spreads its own lines); in a
 * right-to-left layout a row's line runs from the right.
 */
internal class WrapJustify(private val justify: Justify, override val spacing: Dp) : Arrangement.HorizontalOrVertical {
  override fun androidx.compose.ui.unit.Density.arrange(
    totalSize: Int,
    sizes: IntArray,
    layoutDirection: androidx.compose.ui.unit.LayoutDirection,
    outPositions: IntArray,
  ) {
    val gap = spacing.roundToPx()
    val used = sizes.sum() + gap * (sizes.size - 1).coerceAtLeast(0)
    val (lead, extra) = justifySpread(justify, (totalSize - used).toFloat(), sizes.size)
    val rtl = layoutDirection == androidx.compose.ui.unit.LayoutDirection.Rtl
    var x = lead
    sizes.forEachIndexed { index, size ->
      val start = kotlin.math.round(x).toInt()
      outPositions[index] = if (rtl) totalSize - start - size else start
      x += size + gap + extra
    }
  }

  // A wrapping column's line, top to bottom.
  override fun androidx.compose.ui.unit.Density.arrange(totalSize: Int, sizes: IntArray, outPositions: IntArray) =
    arrange(totalSize, sizes, androidx.compose.ui.unit.LayoutDirection.Ltr, outPositions)

  override fun toString() = "WrapJustify($justify, $spacing)"
}

/**
 * `.hoverHighlight(active)` on a stack (Bloom's `SubtleHover`): the theme's wash behind its children while `active` is true, cross-faded
 * over 150 ms, so several views light up as one. A pointer's wash (`.hoverHighlight()`, `active` none) is the web's: Android draws none.
 */
@Composable @androidx.compose.ui.UiComposable
private fun Modifier.hoverWash(active: Boolean?): Modifier {
  if (active == null) return this
  val wash by animateColorAsState(if (active) Colors.wash else Color.Transparent, tween(150), label = "hoverWash")
  return this.background(wash)
}

// As with the DOM's .bl-gapped, a stack with explicit room between children owns
// the gap beside a section. A nested stack establishes its own spacing again.
private val LocalStackHasGap = staticCompositionLocalOf { false }

/**
 * `VStack(alignment:spacing:) { }`: React Native's flex column (`FlexColumn`). `.verticalSpacing()`
 * is the gap between its children (CSS's `rowGap`, over `spacing`); `.horizontalSpacing()` is
 * the gap across, which a single column has none of. With `.wrap()`, children that do not fit
 * flow onto further lines, as `flexWrap: 'wrap'` does (Compose's FlowColumn, or [FlexWrapRow] along
 * `.axis(.horizontal)`): a column wraps only where its height is bounded, as on the web.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable @androidx.compose.ui.UiComposable
fun VStack(
  alignment: HAlign = HAlign.leading,
  spacing: Dp = 0.dp,
  foreground: Color? = null,
  justify: Justify = Justify.start,
  modifier: Modifier = Modifier,
  // In a row, as wide as its content, its full-width children stretched to that (React Native's
  // column in a row), not to the row's room. The emitter sets it when a child fills the width.
  fitContent: Boolean = false,
  horizontalSpacing: Dp? = null,
  verticalSpacing: Dp? = null,
  hoverHighlight: Boolean? = null,
  // `.axis(.horizontal)`, or one a breakpoint's variant sets (`.when(.lg) { v in v.axis(.horizontal) }`): the same children side
  // by side, as the DOM's flex direction turns; the alignment is then across the row (leading is its top).
  axis: Axis = Axis.vertical,
  // `.wrap()`: children that do not fit flow onto further lines (`flex-wrap: wrap`), the spacing between them along and across.
  wrap: Boolean = false,
  content: @Composable ColumnScope.() -> Unit,
) {
  // Only a flexible column needs a content width. In particular a .frame(width:)
  // or .grow() parent already sized it. IntrinsicSize.Max asks even in that case
  // and crashes if the column contains subcomposed children such as a slider.
  val modifier = (if (fitContent) modifier.layout { child, room ->
    val width = if (room.hasFixedWidth) room.maxWidth
      else child.maxIntrinsicWidth(room.maxHeight).coerceIn(room.minWidth, room.maxWidth)
    val placed = child.measure(room.copy(minWidth = width, maxWidth = width))
    layout(placed.width, placed.height) { placed.place(0, 0) }
  } else modifier).hoverWash(hoverHighlight)
  val column = @Composable {
    if (axis == Axis.horizontal) {
      val across = when (alignment) {
        HAlign.center -> Alignment.CenterVertically
        HAlign.trailing, HAlign.end -> Alignment.Bottom
        else -> Alignment.Top
      }
      val gap = horizontalSpacing ?: spacing
      if (wrap) {
        FlexWrapRow(gap, verticalSpacing ?: spacing, across, modifier, justify = justify) { with(FlexColumnScope) { content() } }
      } else {
        FlexRow(gap, across, modifier, justify = justify) { with(FlexColumnScope) { content() } }
      }
    } else {
      val across = when (alignment) {
        HAlign.center -> Alignment.CenterHorizontally
        HAlign.trailing, HAlign.end -> Alignment.End
        else -> Alignment.Start
      }
      val gap = verticalSpacing ?: spacing
      if (wrap) {
        androidx.compose.foundation.layout.FlowColumn(
          modifier,
          verticalArrangement = if (justify == Justify.start) Arrangement.spacedBy(gap) else WrapJustify(justify, gap),
          horizontalArrangement = Arrangement.spacedBy(horizontalSpacing ?: spacing),
          itemHorizontalAlignment = across,
          content = content,
        )
      } else {
        FlexColumn(gap, across, modifier, justify = justify, content = content)
      }
    }
  }
  CompositionLocalProvider(LocalStackHasGap provides ((verticalSpacing ?: spacing) > 0.dp)) {
    if (foreground == null) column() else CompositionLocalProvider(LocalForeground provides foreground) { column() }
  }
}

/**
 * `HStack(alignment:spacing:) { }`: React Native's flex row (`FlexRow`). With `.wrap()`, its
 * children flow onto as many lines as they need, the spacing between them across and down, as
 * React Native's `flexWrap: 'wrap'` with a `gap` does ([FlexWrapRow]).
 * `.horizontalSpacing()` is the gap between children side by side (CSS's `columnGap`) and
 * `.verticalSpacing()` the gap between wrapped lines (`rowGap`), each over `spacing`.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable @androidx.compose.ui.UiComposable
fun HStack(
  alignment: VAlign = VAlign.center,
  spacing: Dp = 0.dp,
  foreground: Color? = null,
  wrap: Boolean = false,
  justify: Justify = Justify.start,
  modifier: Modifier = Modifier,
  horizontalSpacing: Dp? = null,
  verticalSpacing: Dp? = null,
  hoverHighlight: Boolean? = null,
  // `.axis(.vertical)`, or one a breakpoint's variant sets: the same children one under another, as the DOM's flex direction
  // turns; the alignment is then across the column (top is its leading edge).
  axis: Axis = Axis.horizontal,
  content: @Composable RowScope.() -> Unit,
) {
  if (axis == Axis.vertical) {
    val acrossColumn = when (alignment) {
      VAlign.center -> Alignment.CenterHorizontally
      VAlign.bottom, VAlign.end -> Alignment.End
      else -> Alignment.Start
    }
    val column = @Composable {
      FlexColumn(verticalSpacing ?: spacing, acrossColumn, modifier.hoverWash(hoverHighlight), justify = justify) {
        with(FlexRowScope) { content() }
      }
    }
    if (foreground == null) column() else CompositionLocalProvider(LocalForeground provides foreground) { column() }
    return
  }
  val modifier = modifier.hoverWash(hoverHighlight)
  val gap = if (LocalToolbarActions.current) ChromeMetrics.topToolbarGap else horizontalSpacing ?: spacing
  val lines = verticalSpacing ?: spacing
  val across = when (alignment) {
    VAlign.top, VAlign.start, VAlign.stretch -> Alignment.Top
    VAlign.bottom, VAlign.end -> Alignment.Bottom
    else -> Alignment.CenterVertically
  }
  val row = @Composable {
    if (wrap) {
      // Bloom's own wrapping row, not Compose's FlowRow: it reads the children's FlexItem, so a weight written where no stack scope
      // is (a helper's root, `bloomGrow`) shares its line as one written in the row's does.
      FlexWrapRow(gap, lines, across, modifier, justify = justify) { with(FlexRowScope) { content() } }
    } else {
      FlexRow(gap, across, modifier, justify = justify, stretch = alignment == VAlign.stretch, content = content)
    }
  }
  if (foreground == null) row() else CompositionLocalProvider(LocalForeground provides foreground) { row() }
}

/**
 * `ZStack(alignment:) { }`: its children over one another, each at the stack's alignment, as a
 * `Box` lays them out. A child that covers the stack ([StackFill], a `LinearGradient`) is measured
 * after the others and given at most their size, so it covers what they size, as SwiftUI's and
 * Bloom's TS renderer (an absolute inset) draw it; a stack of only such children gives each what
 * it is given.
 */
@Composable @androidx.compose.ui.UiComposable
fun ZStack(
  alignment: Align = Align.center,
  modifier: Modifier = Modifier,
  // `.foregroundStyle(…)` on the stack: what it holds draws in it unless it names its own, as on a row or a column.
  foreground: Color? = null,
  hoverHighlight: Boolean? = null,
  content: @Composable () -> Unit,
) {
  if (foreground != null) {
    CompositionLocalProvider(LocalForeground provides foreground) { ZStack(alignment, modifier, null, hoverHighlight, content) }
    return
  }
  val modifier = modifier.hoverWash(hoverHighlight)
  androidx.compose.ui.layout.Layout(content, modifier) { all, constraints ->
    // A pinned child (`.position`) is out of the flow: laid out over the stack once it has its size.
    val pins = all.filter { it.isPinned }
    val measurables = if (pins.isEmpty()) all else all.filter { !it.isPinned }
    val loose = constraints.copy(minWidth = 0, minHeight = 0)
    val placeables = arrayOfNulls<androidx.compose.ui.layout.Placeable>(measurables.size)
    var width = constraints.minWidth
    var height = constraints.minHeight
    val sized = measurables.any { !it.fillsStack }
    measurables.forEachIndexed { index, child ->
      if (sized && child.fillsStack) return@forEachIndexed
      val placeable = child.measure(loose)
      placeables[index] = placeable
      width = maxOf(width, placeable.width)
      height = maxOf(height, placeable.height)
    }
    measurables.forEachIndexed { index, child ->
      if (placeables[index] == null) {
        placeables[index] = child.measure(androidx.compose.ui.unit.Constraints(maxWidth = width, maxHeight = height))
      }
    }
    val box = androidx.compose.ui.unit.IntSize(width, height)
    fun aligned(w: Int, h: Int) = alignment.alignment.align(androidx.compose.ui.unit.IntSize(w, h), box, layoutDirection)
    val pinned = measurePinned(pins, width, height, staticX = { w -> aligned(w, 0).x }, staticY = { h -> aligned(0, h).y })
    layout(width, height) {
      // In the order written: a pinned child is drawn over the children before it.
      var flow = 0
      var pin = 0
      for (m in all) {
        if (m.isPinned) {
          pinned[pin++].let { (p, at) -> p.place(at) }
        } else {
          val placeable = placeables[flow++] ?: continue
          placeable.place(aligned(placeable.width, placeable.height))
        }
      }
    }
  }
}

/**
 * `view.overlay(other, .top)`: `other` drawn over `view` at `alignment`, sized by it (given at most its size) and taking no room of its own,
 * as SwiftUI's overlay and the web's (`position: absolute` over the view) draw it: Oxy's terms notice floating over the top of an app's shell.
 * The view keeps the constraints it is given, so a shell that fills the window still does.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomOverlay(
  alignment: Align = Align.center,
  modifier: Modifier = Modifier,
  overlay: @Composable () -> Unit,
  content: @Composable () -> Unit,
) {
  // In a toolbar, a scroll viewport records the base once. A nested overlay
  // contributes its own area (e.g. a tray's gradient) only to the layers above it.
  val screen = LocalScreenBackdrop.current
  val outer = LocalOverlayContent.current
  val scope = if (screen == null) null else remember(screen, outer) { ChromeLayers(outer) }
  val layers: List<@Composable @androidx.compose.ui.UiComposable () -> Unit> =
    if (scope == null) listOf(content, overlay) else listOf(
      { CompositionLocalProvider(LocalOverlayContent provides scope) { content() } },
      {
        CompositionLocalProvider(LocalOverlayLens provides scope, LocalOverlayContent provides null) {
          if (outer == null) overlay()
          else Box(Modifier.chromeBacking(outer), contentAlignment = alignment.alignment) { overlay() }
        }
      },
    )
  androidx.compose.ui.layout.Layout(
    contents = layers,
    modifier = modifier,
  ) { (contentMeasurables, overlayMeasurables), constraints ->
    val placed = contentMeasurables.map { it.measure(constraints) }
    val width = placed.maxOfOrNull { it.width } ?: constraints.minWidth
    val height = placed.maxOfOrNull { it.height } ?: constraints.minHeight
    val box = androidx.compose.ui.unit.IntSize(width, height)
    val over = overlayMeasurables.map { it.measure(androidx.compose.ui.unit.Constraints(maxWidth = width, maxHeight = height)) }
    layout(width, height) {
      placed.forEach { it.place(0, 0) }
      over.forEach { it.place(alignment.alignment.align(androidx.compose.ui.unit.IntSize(it.width, it.height), box, layoutDirection)) }
    }
  }
}

/**
 * A `ZStack` child that covers the stack's other children rather than sizing the stack (see
 * [ZStack]): `LinearGradient`'s. Any other parent data a child has (a row's weight) stays its own.
 */
private val androidx.compose.ui.layout.Measurable.fillsStack: Boolean
  get() = parentData === StackFill || (parentData as? FlexItem)?.fillsStack == true

internal object StackFill : androidx.compose.ui.layout.ParentDataModifier {
  override fun androidx.compose.ui.unit.Density.modifyParentData(parentData: Any?): Any = when (parentData) {
    is FlexItem -> parentData.apply { fillsStack = true }
    null -> StackFill
    else -> parentData
  }
}

/** Where a ZStack's children sit (`ZStack(alignment:)`, the spec's `overlayAlignment`). */
enum class Align(val alignment: Alignment) {
  center(Alignment.Center),
  top(Alignment.TopCenter),
  bottom(Alignment.BottomCenter),
  leading(Alignment.CenterStart),
  trailing(Alignment.CenterEnd),
  topLeading(Alignment.TopStart),
  topTrailing(Alignment.TopEnd),
  bottomLeading(Alignment.BottomStart),
  bottomTrailing(Alignment.BottomEnd),
}

/** `Spacer()` in a stack: the room left. */
@Composable @androidx.compose.ui.UiComposable
fun RowScope.Spacer(modifier: Modifier = Modifier) = androidx.compose.foundation.layout.Spacer(modifier.weight(1f))

@Composable @androidx.compose.ui.UiComposable
fun ColumnScope.Spacer(modifier: Modifier = Modifier) = androidx.compose.foundation.layout.Spacer(modifier.weight(1f))

/** A view slot loses the lexical RowScope. Pass the same weight as a direct
 * child. Only a flex parent reads it, so a layer in a ZStack keeps its frame. */
@Composable @androidx.compose.ui.UiComposable
fun Spacer(modifier: Modifier = Modifier) = androidx.compose.foundation.layout.Spacer(modifier.bloomGrow())

/**
 * `EmptyView()`: draws nothing and emits no layout node, so it takes no room and a stack gives it
 * no spacing. A view that only runs effects has it as its body; its `.task`, `.onChange`,
 * `.onAppear` and `.onDisappear` are the view's own effects, emitted beside it.
 */
@Suppress("UNUSED_PARAMETER")
@Composable @androidx.compose.ui.UiComposable
fun EmptyView(modifier: Modifier = Modifier) {}

/** A scroll's direction (`.axis()`). */
enum class Axis { horizontal, vertical }

/**
 * `ScrollArea { … }.axis(.horizontal)`: its content scrolled along the axis, laid out along it as
 * React Native's content container lays it (a column, or a row when horizontal), `.spacing()`
 * apart, inside `.contentMargins()` (`contentModifier`, the container's padding, which scrolls
 * with the content).
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable @androidx.compose.ui.UiComposable
fun ScrollArea(
  axis: Axis = Axis.vertical,
  spacing: Dp = 0.dp,
  contentModifier: Modifier = Modifier,
  modifier: Modifier = Modifier,
  // `.restorationKey("feed")`: the offset is kept under this key (saved with the screen's state, so it comes back with the screen
  // and across a restart of the process), not under the call's place in the tree.
  restorationKey: String? = null,
  // `.focusScrollAnchor(.bottom)`: where this scroll, vertical, holds the view the D-pad's focus is on while keys drive the app
  // ([FocusScrollAnchor]); a third of its length from its top when none is named, as every page's.
  focusScrollAnchor: FocusScrollAnchor? = null,
  // `.defaultScrollAnchor(.bottom)` (SwiftUI's, a list's): vertical, it starts at its end and follows it as the content grows while the
  // reader is there (a command's output); scrolled away from it, nothing moves under them ([FollowEnd]).
  defaultScrollAnchor: ScrollAnchor = ScrollAnchor.top,
  // `.onAwayFromBottom { away in … }`: told when its end leaves its view (more than a line from it) and comes back: a "Jump to latest".
  onAwayFromBottom: ((Boolean) -> Unit)? = null,
  // `.scrollToEnd($jump)`: a request: written true, it goes to its end (animated, so it follows again), then false is written back.
  scrollToEnd: so.oxy.bloom.std.Binding<Boolean>? = null,
  content: @Composable () -> Unit,
) {
  val anchorsAtEnd = axis == Axis.vertical && defaultScrollAnchor == ScrollAnchor.bottom
  // Anchored at its end, it is first laid out there: the offset asked for is clamped to the end once the content is measured.
  val state = rememberSaveable(key = restorationKey, saver = ScrollState.Saver) { ScrollState(if (anchorsAtEnd) Int.MAX_VALUE else 0) }
  if (axis == Axis.vertical && (anchorsAtEnd || onAwayFromBottom != null || scrollToEnd != null)) {
    FollowEnd(state, anchorsAtEnd, onAwayFromBottom, scrollToEnd)
  }
  if (axis == Axis.horizontal) {
    // While keys drive the app, a row keeps the focused card where it is until it would leave the row, then shows it at the edge (a TV
    // app's row, [LocalRowBringIntoView]); its content reads the page's again. Back from a card past its first returns to the first
    // ([RowBack]).
    val outer = androidx.compose.foundation.gestures.LocalBringIntoViewSpec.current
    val row = remember { RowFocus() }
    RowBack(row, state)
    androidx.compose.runtime.CompositionLocalProvider(
      androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides (LocalRowBringIntoView.current ?: outer),
    ) {
      ScrollGlassViewport(modifier) { viewport, events ->
        Row(viewport.horizontalScroll(state, events).then(contentModifier), horizontalArrangement = Arrangement.spacedBy(spacing)) {
          androidx.compose.runtime.CompositionLocalProvider(
            androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides outer,
            LocalRowFocus provides row,
          ) {
            content()
          }
        }
      }
    }
  } else {
    // On a TV, the sections it scrolls read its box to dim the ones its edges cut ([PageViewport]).
    val page = if (LocalTv.current) remember { PageViewport() } else null
    // A scroller of the screen's top chrome stack, as a [ScrollView] is: the first one shown is the screen's page, whose scroll the top toolbar's
    // edge reads (its `.scrollEdge`), and what it holds reads it (`.scrollLinked`). A screen whose page was a `ScrollArea` (a post, Explore,
    // Settings) had no edge under its title.
    val offset = remember(state) { ScrollOffset { state.value.toFloat() } }
    rememberStackSource(offset)
    // Its own anchor for the focus ([focusAnchorSpec]), its head kept while the focus is on its first screen ([PageHeadPivot]); its
    // content reads the page's again.
    val outer = androidx.compose.foundation.gestures.LocalBringIntoViewSpec.current
    val scrolledBy = remember(state) { { state.value.toFloat() } }
    androidx.compose.runtime.CompositionLocalProvider(
      androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides focusAnchorSpec(focusScrollAnchor, outer, scrolledBy),
    ) {
      ScrollGlassViewport(modifier) { viewport, events ->
        Column(viewport.pageViewport(page).verticalScroll(state, events).then(contentModifier), verticalArrangement = Arrangement.spacedBy(spacing)) {
          androidx.compose.runtime.CompositionLocalProvider(
            androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides outer,
            LocalPageViewport provides page,
            LocalRowFocus provides null,
            LocalScrollOffset provides offset,
            LocalSelectionScroll provides remember(state) { SelectionScroll(state) },
          ) { content() }
        }
      }
    }
  }
}

/** How far from its end a scroll may be and the reader still be at it: a line, as the web's (`SCROLL_END_AWAY`). */
private val SCROLL_END_SLACK = 24.dp

/**
 * A vertical [ScrollArea]'s end: whether the reader is at it (within [SCROLL_END_SLACK]), told to [onAwayFromBottom] when it changes; with
 * [follows], content that grows while they are there scrolls in (the offset goes to the new end), and a scroll of the reader's away from
 * it stops that until they are back. [request] (`.scrollToEnd`) goes to the end and writes false back.
 */
@Composable @androidx.compose.ui.UiComposable
private fun FollowEnd(
  state: ScrollState,
  follows: Boolean,
  onAwayFromBottom: ((Boolean) -> Unit)?,
  request: so.oxy.bloom.std.Binding<Boolean>?,
) {
  val slack = with(androidx.compose.ui.platform.LocalDensity.current) { SCROLL_END_SLACK.toPx() }
  val tell by androidx.compose.runtime.rememberUpdatedState(onAwayFromBottom)
  val following = remember { androidx.compose.runtime.mutableStateOf(true) }
  androidx.compose.runtime.LaunchedEffect(state, follows, slack) {
    var away: Boolean? = null
    androidx.compose.runtime.snapshotFlow { Triple(state.value, state.maxValue, state.isScrollInProgress) }.collect { (value, max, dragging) ->
      val atEnd = max - value <= slack
      if (dragging || !follows) following.value = atEnd
      else if (following.value && value < max) state.scrollTo(max)
      val now = !following.value
      if (now != away) {
        away = now
        tell?.invoke(now)
      }
    }
  }
  val asked = request?.get?.invoke() == true
  androidx.compose.runtime.LaunchedEffect(asked) {
    if (!asked) return@LaunchedEffect
    following.value = true
    state.animateScrollTo(state.maxValue)
    request?.set?.invoke(false)
  }
}

/** The edge a `.safeAreaInset(edge, view)` pins its view at. */
enum class InsetEdge { top, bottom }

/** A box's top and bottom padding in px, read when it is laid out (not when it is composed). */
private fun Modifier.insetPadding(
  top: androidx.compose.ui.unit.Density.() -> Int,
  bottom: androidx.compose.ui.unit.Density.() -> Int,
): Modifier = layout { measurable, constraints ->
  val up = top()
  val down = bottom()
  val vertical = up + down
  val placeable = measurable.measure(constraints.copy(minHeight = (constraints.minHeight - vertical).coerceAtLeast(0), maxHeight = if (constraints.hasBoundedHeight) (constraints.maxHeight - vertical).coerceAtLeast(0) else constraints.maxHeight))
  layout(placeable.width, constraints.constrainHeight(placeable.height + vertical)) { placeable.placeRelative(0, up) }
}

/**
 * A list's content padding: [top] fixed, the bottom the chrome's foot as of the measure. A lazy list reads its padding while measuring, so
 * the read is tracked by the measure, not the composition: the room changing re-measures the list and recomposes nothing.
 */
private class ChromePadding(
  private val top: androidx.compose.ui.unit.Dp,
  private val chrome: ChromeInsets,
  private val units: androidx.compose.ui.unit.Density,
) : androidx.compose.foundation.layout.PaddingValues {
  // The toolbar's stacked title and accessory ([ChromeInsets.topReserve]) are read as the list measures: kept clear in its first frame.
  override fun calculateTopPadding() = top + with(units) { chrome.topReservePx().toDp() }
  override fun calculateBottomPadding() = with(units) { chrome.footPx(units).toDp() }
  override fun calculateLeftPadding(layoutDirection: androidx.compose.ui.unit.LayoutDirection) = 0.dp
  override fun calculateRightPadding(layoutDirection: androidx.compose.ui.unit.LayoutDirection) = 0.dp
}

/** `ScrollView { … }`: a vertical scroll of a column. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable @androidx.compose.ui.UiComposable
fun ScrollView(
  modifier: Modifier = Modifier,
  // `.safeAreaInset(.bottom, view, spacing)`: the view pinned at the scroll's `insetEdge`; the content
  // is inset by its measured height and the spacing, so it scrolls clear of it.
  insetEdge: InsetEdge = InsetEdge.bottom,
  inset: (@Composable () -> Unit)? = null,
  insetSpacing: Dp = 0.dp,
  // `.contentView { v in … }`: the layout of the view inside the content container (its padding,
  // its spacing and alignment), as React Native's `contentContainerStyle` holds it.
  contentModifier: Modifier = Modifier,
  contentSpacing: Dp = 0.dp,
  contentAlignment: HAlign = HAlign.leading,
  // `.contentGrows()`: the content is at least as tall as the scroll's own box (the web's `flex-grow`), so a short page still fills it.
  contentGrows: Boolean = false,
  // `.restorationKey("feed")`: the offset is kept under this key, as for [ScrollArea].
  restorationKey: String? = null,
  // `.refreshable { await reload() }` (SwiftUI's): a pull past the top runs it ([PullToRefresh]), refreshing until it returns.
  refreshable: (suspend () -> Unit)? = null,
  // `.onEndReached(load, threshold)`: once the end is within `endThreshold` viewports of what shows, once for each length of the
  // content (a list's `onEndReachedThreshold`, as [VirtualList]'s).
  onEndReached: (() -> Unit)? = null,
  endThreshold: Double = 0.5,
  // `.refreshable({ refreshing, onRefresh })`: a pull past the top runs `onRefresh`, and the app says while it is `refreshing` (as
  // [VirtualList]'s).
  refreshing: Boolean = false,
  onRefresh: (() -> Unit)? = null,
  // `onPull`: the app's own indicator, told the pull's progress ([PullToRefresh]); the scroll draws no disc then.
  onPull: ((Double) -> Unit)? = null,
  // `.focusScrollAnchor(.bottom)`: where it holds the view the D-pad's focus is on while keys drive the app, as for [ScrollArea].
  focusScrollAnchor: FocusScrollAnchor? = null,
  content: @Composable ColumnScope.() -> Unit,
) {
  if (onRefresh != null) {
    PullToRefresh(refreshing, onRefresh, modifier = modifier, onPull = onPull) {
      ScrollView(Modifier, insetEdge, inset, insetSpacing, contentModifier, contentSpacing, contentAlignment, contentGrows, restorationKey, refreshable, onEndReached, endThreshold, focusScrollAnchor = focusScrollAnchor, content = content)
    }
    return
  }
  if (refreshable != null) {
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    val action by rememberUpdatedState(refreshable)
    PullToRefresh(refreshing, {
      scope.launch {
        refreshing = true
        try { action() } finally { refreshing = false }
      }
    }, modifier) {
      ScrollView(Modifier, insetEdge, inset, insetSpacing, contentModifier, contentSpacing, contentAlignment, contentGrows, restorationKey, null, onEndReached, endThreshold, focusScrollAnchor = focusScrollAnchor, content = content)
    }
    return
  }
  val across = when (contentAlignment) {
    HAlign.center -> Alignment.CenterHorizontally
    HAlign.trailing, HAlign.end -> Alignment.End
    else -> Alignment.Start
  }
  RecomposeProbe.hit("ScrollView")
  // The screen's chrome (the floating top toolbar and bar) keeps its room at either end of the scroll.
  val chrome = LocalChromeInsets.current
  // On a TV, the sections it scrolls read its box to dim the ones its edges cut ([PageViewport]).
  val page = if (LocalTv.current) remember { PageViewport() } else null
  val scrolled = rememberSaveable(key = restorationKey, saver = ScrollState.Saver) { ScrollState(0) }
  if (onEndReached != null) {
    val reach by rememberUpdatedState(onEndReached)
    LaunchedEffect(scrolled) {
      var askedAt = -1
      androidx.compose.runtime.snapshotFlow { Triple(scrolled.value, scrolled.maxValue, scrolled.viewportSize) }.collect { (at, max, viewport) ->
        if (max == Int.MAX_VALUE || max <= 0 || viewport <= 0) return@collect
        if (max - at <= endThreshold * viewport && askedAt != max) {
          askedAt = max
          reach()
        }
      }
    }
  }
  // A scroller of the screen's top chrome stack: the first one shown is the screen's page, whose scroll the top toolbar's edge reads.
  val offset = remember(scrolled) { ScrollOffset { scrolled.value.toFloat() } }
  val source = rememberStackSource(offset)
  val speaks = LocalChromeStack.current?.speaks(source) == true
  val previousInset = remember(scrolled) { intArrayOf(-1) }
  val followEnd = if (chrome.followBottomToolbar && speaks) Modifier.layout { measurable, constraints ->
    val inset = chrome.footPx(this)
    val changed = previousInset[0] >= 0 && previousInset[0] != inset
    val wasAtEnd = scrolled.maxValue != Int.MAX_VALUE && scrolled.value >= scrolled.maxValue - 1
    // verticalScroll updates maxValue in measure. Preserve the last message's distance from
    // the keyboard in this layout pass, while leaving a mid-history reader in place.
    val child = measurable.measure(constraints)
    if (changed && wasAtEnd && !scrolled.isScrollInProgress) {
      scrolled.dispatchRawDelta((scrolled.maxValue - scrolled.value).toFloat())
    }
    previousInset[0] = inset
    layout(child.width, child.height) { child.place(0, 0) }
  } else Modifier
  // The pinned view's height, in px: written when it is laid out and read only in layout blocks, so a view that grows (a composer
  // taking a line more) moves the content's end without recomposing the scroll.
  val insetHeight = remember { androidx.compose.runtime.mutableIntStateOf(0) }
  val density = androidx.compose.ui.platform.LocalDensity.current
  val insetSpacingPx = with(density) { insetSpacing.roundToPx() }
  val room: () -> Int = { if (inset == null) 0 else insetHeight.intValue + insetSpacingPx }
  // Its own anchor for the focus ([focusAnchorSpec]), its head kept while the focus is on its first screen ([PageHeadPivot]); its
  // content reads the page's again.
  val outerFocusSpec = androidx.compose.foundation.gestures.LocalBringIntoViewSpec.current
  val scrolledBy = remember(scrolled) { { scrolled.value.toFloat() } }
  androidx.compose.runtime.CompositionLocalProvider(
    androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides focusAnchorSpec(focusScrollAnchor, outerFocusSpec, scrolledBy),
  ) {
  androidx.compose.runtime.CompositionLocalProvider(
    LocalScrollOffset provides offset,
    LocalSelectionScroll provides remember(scrolled) { SelectionScroll(scrolled) },
  ) {
    // A Box's layout that measures the pinned view first: its height is written as it is measured, so the content's ends keep clear of it in the
    // same pass, from the first frame (a height told after layout reached them a frame late).
    androidx.compose.ui.layout.Layout(content = {
      ScrollGlassViewport(Modifier.screenViewport().then(followEnd)) { viewport, events ->
        Column(viewport.pageViewport(page).verticalScroll(scrolled, events)) {
          androidx.compose.foundation.layout.Spacer(
            Modifier.heightFrom { (chrome.top - chrome.underlay).roundToPx() + chrome.topReservePx() + if (insetEdge == InsetEdge.top) room() else 0 },
          )
          // The screen's large title (`.titleDisplay(.large)`), its first row, when this scroll speaks for the screen.
          LargeTitleRow(speaks)
          // The box's height is the floor of the content's: the constraint says it, nothing is measured after the fact.
          // On a TV, the sections it scrolls read its box ([PageViewport]); a row around the scroll is not theirs.
          androidx.compose.runtime.CompositionLocalProvider(
            androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides outerFocusSpec,
            LocalPageViewport provides page,
            LocalRowFocus provides null,
          ) {
            Column(
              Modifier.fillMaxWidth().then(if (contentGrows) Modifier.weight(1f, fill = true) else Modifier).then(contentModifier),
              verticalArrangement = Arrangement.spacedBy(contentSpacing),
              horizontalAlignment = across,
              content = content,
            )
          }
          androidx.compose.foundation.layout.Spacer(
            Modifier.heightFrom { chrome.footPx(this) + if (insetEdge == InsetEdge.bottom) room() else 0 },
          )
        }
      }
      if (inset != null) {
        // Above the screen's chrome at the same edge: the bar the screen keeps there stays in front.
        Box(
          Modifier.layoutId(ScrollInsetSlot)
            .fillMaxWidth()
            .insetPadding(
              top = { if (insetEdge == InsetEdge.top) (chrome.top - chrome.underlay).roundToPx() + chrome.topReservePx() else 0 },
              bottom = { if (insetEdge == InsetEdge.bottom) chrome.footPx(this) else 0 },
            )
            .layout { measurable, constraints ->
              val placeable = measurable.measure(constraints)
              if (insetHeight.intValue != placeable.height) insetHeight.intValue = placeable.height
              layout(placeable.width, placeable.height) { placeable.place(0, 0) }
            },
        ) {
          androidx.compose.runtime.CompositionLocalProvider(
            androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides outerFocusSpec,
          ) { inset() }
        }
      }
    }, modifier = modifier.screenViewport()) { measurables, constraints ->
      val loose = constraints.copy(minWidth = 0, minHeight = 0)
      val pinned = measurables.firstOrNull { it.layoutId == ScrollInsetSlot }?.measure(loose)
      val placeables = measurables.map { if (it.layoutId == ScrollInsetSlot) pinned!! else it.measure(loose) }
      val width = maxOf(constraints.minWidth, placeables.maxOfOrNull { it.width } ?: 0)
      val height = maxOf(constraints.minHeight, placeables.maxOfOrNull { it.height } ?: 0)
      layout(width, height) {
        for (p in placeables) {
          if (p !== pinned) p.placeRelative(0, 0)
          else p.place((width - p.width) / 2, if (insetEdge == InsetEdge.top) 0 else height - p.height)
        }
      }
    }
  }
  }
}

/** The layout id of a [ScrollView]'s pinned view (`.safeAreaInset`): measured before the content that keeps clear of it. */
private object ScrollInsetSlot

/**
 * `VirtualList(items, row)`: a lazy list keyed by the items' ids (recycled rows).
 *
 * Its slots are items of their own, as React Native's FlashList draws them: `.headerContent(v)`
 * before the first row and `.footerContent(v)` after the last (each composed only while in
 * view, as a row is), and `.emptyState(v)` between them when there are no rows. `.onEndReached`
 * runs once the last row in view is within `endThreshold` viewports of the end (FlashList's
 * `onEndReachedThreshold`), once for each length of the list. `.stickyIndices([0])`: those rows
 * (by their index among the rows; the header slot is not one) stay pinned at the list's top once
 * scrolled to it, each until the next pushes it off, as FlashList's `stickyHeaderIndices` do.
 * `.refreshable({ refreshing, onRefresh })`: a pull past the top refreshes ([PullToRefresh]).
 * `.scrollTargetBehavior(.paging)`: a row a page ([PagingList]), with `.scrollPosition(id:)`'s
 * binding as [position]. On a list that does not page, [position] is a request: the row whose id
 * is written is scrolled to the top (animated; the header slot is the lazy list's first item when
 * there is one), and the list writes `null` back once it has, so writing the same id again scrolls
 * again. An id no row has yet waits for the rows to arrive. `.floatingContent(v)`: a view over the rows, held under the screen's top
 * toolbar (and under the list's first sticky row, never over it) whatever the scroll, centred; it takes no room and paints nothing of its own (an
 * "N new posts" pill), drawn by a lazy list ([FloatingOverList]).
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable @androidx.compose.ui.UiComposable
fun <T> VirtualList(
  items: List<T>,
  modifier: Modifier = Modifier,
  headerContent: (@Composable () -> Unit)? = null,
  footerContent: (@Composable () -> Unit)? = null,
  emptyState: (@Composable () -> Unit)? = null,
  onEndReached: (() -> Unit)? = null,
  endThreshold: Double = 0.5,
  stickyIndices: List<Long>? = null,
  refreshing: Boolean = false,
  onRefresh: (() -> Unit)? = null,
  // `.refreshable({ …, onPull })`: the app's own indicator, told the pull's progress ([PullToRefresh]); the list draws no disc then.
  onPull: ((Double) -> Unit)? = null,
  paging: Boolean = false,
  position: so.oxy.bloom.std.Binding<String?>? = null,
  restorationKey: String? = null,
  // `.itemKey { item, index in … }`: each row's key (FlashList's `keyExtractor`), for items that are not `Identifiable`; an
  // `Identifiable` item's is its `id`.
  itemKey: ((T, Long) -> String)? = null,
  // `.itemType { item, index in … }`: the kind of each row, the rows of one kind reusing one another's composition (FlashList's
  // `getItemType`, Compose's `contentType`).
  itemType: ((T, Long) -> Any?)? = null,
  // `.contentMaxWidth(664)`: every row's widest, centred in the list (a chat's reading column); without it a row is the list's width.
  contentMaxWidth: Number? = null,
  // `.keyboardNavigation(.rows)`: the rows are one focus group for a keyboard or a D-pad ([KeyboardRow]).
  keyboardNavigation: Boolean = false,
  // `.onAwayFromTop { away in … }`: told when the list leaves its top (more than a point from it) and comes back, only when that changes.
  onAwayFromTop: ((Boolean) -> Unit)? = null,
  // `.floatingContent(pill)`: a view floating over the rows under the screen's top toolbar ([FloatingOverList]).
  floatingContent: (@Composable () -> Unit)? = null,
  // `.defaultScrollAnchor(.bottom)` (SwiftUI's): the list starts at its end, as a conversation does: its rows laid out from the foot
  // (a short one rests over the composer), its first frame at the newest row, a row that arrives at the end keeping the end in view.
  defaultScrollAnchor: ScrollAnchor = ScrollAnchor.top,
  // `.onAwayFromBottom { away in … }`: told when the list leaves its end (more than a line from it) and comes back.
  onAwayFromBottom: ((Boolean) -> Unit)? = null,
  // `.headerFitsContent()`: the header is its content's height and the list's width, its container stretched across (the DOM's
  // `flex: none; align-self: stretch`). A lazy list never stretches an item to the viewport, so the height is the item's own already.
  headerFitsContent: Boolean = false,
  row: @Composable (VirtualListRow<T>) -> Unit,
) {
  val header: (@Composable () -> Unit)? =
    if (headerFitsContent && headerContent != null) { { Box(Modifier.fillMaxWidth()) { headerContent() } } } else headerContent
  val keyed = remember(items, itemKey) {
    items.mapIndexed { i, item -> KeyedRow(item, itemKey?.invoke(item, i.toLong()) ?: (item as? Identifiable)?.id?.toString() ?: i.toString()) }
  }
  val kind: ((Int, KeyedRow<T>) -> Any?)? = itemType?.let { type -> { i, r -> type(r.value, i.toLong()) } }
  val column = contentMaxWidth?.toFloat()?.dp
  val keys = if (keyboardNavigation) remember { KeyboardRows() } else null
  keys?.count = keyed.size
  val draw: @Composable (VirtualListRow<KeyedRow<T>>) -> Unit = { r ->
    if (column == null) {
      row(VirtualListRow(r.item.value, r.index))
    } else {
      Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
        Box(Modifier.widthIn(max = column).fillMaxWidth()) { row(VirtualListRow(r.item.value, r.index)) }
      }
    }
  }
  IdentifiedVirtualList(
    keyed, modifier, header, footerContent, emptyState, onEndReached, endThreshold, stickyIndices, refreshing, onRefresh,
    paging, position, restorationKey, kind, onAwayFromTop, floatingContent, onPull, defaultScrollAnchor, onAwayFromBottom,
  ) { r ->
    if (keys == null) draw(r) else KeyboardRow(keys, r.index.toInt()) { draw(r) }
  }
}

/**
 * A row of a [VirtualList] under its key. Equal when its value and key are: a list given equal items again (its parent recomposed, a new
 * list of the same rows) hands each row an equal one, and the row's composition is skipped, as Compose skips a composable whose stable
 * arguments are equal. A plain class was a new value each time, and every row on screen recomposed with its list (a feed row, 3.4 ms).
 */
@androidx.compose.runtime.Immutable
data class KeyedRow<T>(val value: T, override val id: String) : Identifiable

/**
 * The lazy list's item of the row at [at] among [count] rows: after the screen's large title and the header ([leading]) in a list read from its
 * top; in one laid out from its foot (`.defaultScrollAnchor(.bottom)`) the rows are newest first, so the last row is item 0.
 */
internal fun lazyRowIndex(at: Int, count: Int, fromEnd: Boolean, leading: Int): Int =
  if (fromEnd) count - 1 - at else at + leading

/**
 * `@Environment(\.scrollTo)`'s scroll ([TabScrollTargets.toRow]): the item [index] to the top of the list's view, animated or at once. A list read
 * from its top puts the item there itself; one laid out from its foot puts it at the foot, so it is then taken up to the top of the view, as far as
 * the rows after it allow (a row among the newest stays where the end holds it).
 */
internal suspend fun androidx.compose.foundation.lazy.LazyListState.bloomScrollToRow(index: Int, fromEnd: Boolean, animated: Boolean) {
  if (animated) animateScrollToItem(index) else scrollToItem(index)
  if (!fromEnd) return
  val info = layoutInfo.visibleItemsInfo.firstOrNull { it.index == index } ?: return
  val room = layoutInfo.viewportEndOffset - layoutInfo.afterContentPadding - (info.offset + info.size)
  if (room <= 0) return
  if (animated) animateScrollBy(-room.toFloat()) else scrollBy(-room.toFloat())
}

@Composable @androidx.compose.ui.UiComposable
private fun <T : Identifiable> IdentifiedVirtualList(
  items: List<T>,
  modifier: Modifier = Modifier,
  headerContent: (@Composable () -> Unit)? = null,
  footerContent: (@Composable () -> Unit)? = null,
  emptyState: (@Composable () -> Unit)? = null,
  onEndReached: (() -> Unit)? = null,
  endThreshold: Double = 0.5,
  stickyIndices: List<Long>? = null,
  refreshing: Boolean = false,
  onRefresh: (() -> Unit)? = null,
  paging: Boolean = false,
  position: so.oxy.bloom.std.Binding<String?>? = null,
  // `.restorationKey("rows")`: the list's first visible row and its offset are kept under this key, as for [ScrollArea].
  restorationKey: String? = null,
  contentType: ((Int, T) -> Any?)? = null,
  onAwayFromTop: ((Boolean) -> Unit)? = null,
  floatingContent: (@Composable () -> Unit)? = null,
  onPull: ((Double) -> Unit)? = null,
  anchor: ScrollAnchor = ScrollAnchor.top,
  onAwayFromBottom: ((Boolean) -> Unit)? = null,
  row: @Composable (VirtualListRow<T>) -> Unit,
) {
  if (paging) {
    PagingList(items, modifier, position, onEndReached, endThreshold, row)
    return
  }
  if (onRefresh != null) {
    PullToRefresh(refreshing, onRefresh, modifier = modifier, onPull = onPull) {
      IdentifiedVirtualList(items, Modifier, headerContent, footerContent, emptyState, onEndReached, endThreshold, stickyIndices, position = position, restorationKey = restorationKey, contentType = contentType, onAwayFromTop = onAwayFromTop, floatingContent = floatingContent, anchor = anchor, onAwayFromBottom = onAwayFromBottom, row = row)
    }
    return
  }
  // A list in a view that scrolls (a screen's stack: the screen is a scroller) is given no height to
  // be lazy in: a lazy list there would be measured at infinity and crash. It is as long as its rows
  // then, drawn as a column in the page's own scroll, with the chrome's room the page keeps.
  androidx.compose.foundation.layout.BoxWithConstraints(modifier) {
    if (constraints.hasBoundedHeight) {
      LazyVirtualList(items, Modifier, headerContent, footerContent, emptyState, onEndReached, endThreshold, stickyIndices, position, restorationKey, contentType, onAwayFromTop, floatingContent, row, anchor, onAwayFromBottom)
    } else {
      InlineVirtualList(items, headerContent, footerContent, emptyState, onEndReached, row)
    }
  }
}

/** A `VirtualList` in a view that scrolls: its header, rows and footer in a column, as long as they are. */
@Composable @androidx.compose.ui.UiComposable
private fun <T : Identifiable> InlineVirtualList(
  items: List<T>,
  headerContent: (@Composable () -> Unit)?,
  footerContent: (@Composable () -> Unit)?,
  emptyState: (@Composable () -> Unit)?,
  onEndReached: (() -> Unit)?,
  row: @Composable (VirtualListRow<T>) -> Unit,
) {
  Column(Modifier.fillMaxWidth()) {
    headerContent?.invoke()
    if (items.isEmpty() && emptyState != null) emptyState()
    items.forEachIndexed { index, item ->
      androidx.compose.runtime.key(item.id) { row(VirtualListRow(item, index.toLong())) }
    }
    footerContent?.invoke()
  }
  // Every row is drawn, so the end is always in view: once for each length of the list.
  if (onEndReached != null) {
    val action by rememberUpdatedState(onEndReached)
    LaunchedEffect(items.size) { action() }
  }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable @androidx.compose.ui.UiComposable
private fun <T : Identifiable> LazyVirtualList(
  items: List<T>,
  modifier: Modifier,
  headerContent: (@Composable () -> Unit)?,
  footerContent: (@Composable () -> Unit)?,
  emptyState: (@Composable () -> Unit)?,
  onEndReached: (() -> Unit)?,
  endThreshold: Double,
  stickyIndices: List<Long>?,
  position: so.oxy.bloom.std.Binding<String?>?,
  restorationKey: String?,
  contentType: ((Int, T) -> Any?)?,
  onAwayFromTop: ((Boolean) -> Unit)?,
  floatingContent: (@Composable () -> Unit)?,
  row: @Composable (VirtualListRow<T>) -> Unit,
  anchor: ScrollAnchor = ScrollAnchor.top,
  onAwayFromBottom: ((Boolean) -> Unit)? = null,
) {
  // `.defaultScrollAnchor(.bottom)`: the lazy list laid out from its foot (`reverseLayout`) over its rows newest first, so it opens at the end
  // in its first frame and holds the end while rows arrive there (the end row keeps its key at index 0); the rows' own indices are kept.
  val fromEnd = anchor == ScrollAnchor.bottom
  val prepareSidebar = LocalSidebarPreparation.current
  val prefetch = prepareSidebar?.let { remember(it) { SidebarListPrefetch(it) } }
  val state = when {
    // A keyed list: the first visible row and its offset are saved under the key (the state's own saver is the same two numbers).
    restorationKey != null -> rememberSaveable(
      key = restorationKey,
      saver = listSaver<LazyListState, Int>(
        save = { listOf(it.firstVisibleItemIndex, it.firstVisibleItemScrollOffset) },
        restore = { LazyListState(it[0], it[1], prefetch ?: LazyListPrefetchStrategy()) },
      ),
    ) { LazyListState(0, 0, prefetch ?: LazyListPrefetchStrategy()) }
    prefetch != null -> rememberLazyListState(prefetchStrategy = prefetch)
    else -> rememberLazyListState()
  }
  val sticky = remember(stickyIndices, items.size) {
    stickyIndices.orEmpty().map { it.toInt() }.filter { it in items.indices }.distinct().sorted()
  }
  // Whether the list's first item is the screen's large title (below), for the rows' indices.
  val titled = remember { booleanArrayOf(false) }
  if (position != null) {
    val target = position.value
    val latest by rememberUpdatedState(items)
    val write by rememberUpdatedState(position)
    val headed = headerContent != null
    LaunchedEffect(target, items.size) {
      if (target == null) return@LaunchedEffect
      val at = latest.indexOfFirst { it.id.toString() == target }
      if (at < 0) return@LaunchedEffect
      if (fromEnd) state.animateScrollToItem(latest.size - 1 - at)
      else state.animateScrollToItem(at + (if (headed) 1 else 0) + (if (titled[0]) 1 else 0))
      write.set(null)
    }
  }
  // `.onAwayFromTop { away in … }`: the list is away from its top once it has moved more than a point from it (past its first item, or into it), told
  // only when that changes: first when it is drawn already away (a restored place).
  if (onAwayFromTop != null) {
    val tell by rememberUpdatedState(onAwayFromTop)
    val point = with(androidx.compose.ui.platform.LocalDensity.current) { 1.dp.toPx() }
    LaunchedEffect(state, point) {
      var away = false
      androidx.compose.runtime.snapshotFlow { state.firstVisibleItemIndex > 0 || state.firstVisibleItemScrollOffset > point }.collect { now ->
        if (now != away) {
          away = now
          tell(now)
        }
      }
    }
  }
  // `.onAwayFromBottom { away in … }`: laid out from its foot, the list is away from its end once it has moved more than a line from it.
  if (onAwayFromBottom != null) {
    val tell by rememberUpdatedState(onAwayFromBottom)
    val line = with(androidx.compose.ui.platform.LocalDensity.current) { 48.dp.toPx() }
    LaunchedEffect(state, line, fromEnd) {
      var away: Boolean? = null
      androidx.compose.runtime.snapshotFlow {
        if (fromEnd) state.firstVisibleItemIndex > 0 || state.firstVisibleItemScrollOffset > line else state.canScrollForward
      }.collect { now ->
        if (now != away) {
          away = now
          tell(now)
        }
      }
    }
  }
  // The tab's page this list scrolls (`TabScrollTargets`): a tab pressed again takes it back to its top before its reselect. The screen's
  // `@Environment(\.scrollTo)` finds its rows there too, by their keys, in the rows given (a row not composed yet included).
  val tabScroll = LocalTabScroll.current
  val inSight = LocalLayerVisible.current
  val rowsNow by rememberUpdatedState(items)
  val fromEndNow by rememberUpdatedState(fromEnd)
  val headedNow by rememberUpdatedState(headerContent != null)
  if (tabScroll != null) {
    DisposableEffect(state, tabScroll, inSight) {
      val target = TabScrollTargets.Target(
        atTop = { state.firstVisibleItemIndex == 0 && state.firstVisibleItemScrollOffset == 0 },
        // Far down, a jump near the top first, so the animation is a short one. Item 0 is the list's first: its large title or its
        // header when it has one, so the header and the tabs above the first row come back into sight.
        toTop = {
          if (state.firstVisibleItemIndex > 8) state.scrollToItem(8)
          state.animateScrollToItem(0)
        },
        visible = inSight,
        holds = { id -> rowsNow.any { it.id.toString() == id } },
        // The row to the top of the list's view, as `.scrollPosition(id:)` puts it; at once with the system's animations off.
        toRow = { id ->
          val at = rowsNow.indexOfFirst { it.id.toString() == id }
          if (at >= 0) {
            val index = lazyRowIndex(at, rowsNow.size, fromEndNow, (if (headedNow) 1 else 0) + (if (titled[0]) 1 else 0))
            state.bloomScrollToRow(index, fromEndNow, android.animation.ValueAnimator.areAnimatorsEnabled())
          }
        },
      )
      tabScroll.add(target)
      onDispose { tabScroll.remove(target) }
    }
  }
  // The list's scroll for `.scrollLinked` inside it, read in a draw layer only (no recomposition).
  val listDensity = androidx.compose.ui.platform.LocalDensity.current
  val offset = remember(state, listDensity) { listScrollOffset(state, listDensity) }
  // A scroller of the screen's top chrome stack (ADR 0020): the first one shown is the screen's page. Its pinned rows join the stack as they are
  // composed (below), each where it is in the list's flow; the stack derives the toolbar's fill, edge and dock from them. The lazy list's
  // offsets start at its content's start, the top toolbar's foot.
  val source = rememberStackSource(offset)
  // The screen's large title (`.titleDisplay(.large)`) is the list's first item while the list is the screen's page.
  val screenStack = LocalChromeStack.current
  val groupSurface = Colors.surfaceFill
  val largeTitle = if (screenStack?.speaks(source) == true) screenStack.largeTitle else null
  titled[0] = largeTitle != null
  // A keyboard-navigable row not composed yet is scrolled to ([KeyboardRow]): its place among the lazy list's items, after the title and the header.
  val leading = (if (largeTitle != null) 1 else 0) + (if (headerContent != null) 1 else 0)
  // The lazy list's items before the rows, read where a pinned row's place is (its row's index plus these).
  val before = remember { intArrayOf(0) }
  before[0] = leading
  val rowScroll: suspend (Int) -> Unit = remember(state, leading) { { index -> state.scrollToItem(index + leading) } }
  androidx.compose.runtime.CompositionLocalProvider(
    LocalScrollOffset provides offset,
    LocalRowScroll provides rowScroll,
    LocalSelectionScroll provides remember(state, fromEnd) { SelectionScroll(state, fromEnd) },
  ) {
  // The chrome floating over the list (a top toolbar, the bar): its first and last rows rest clear of it.
  val chrome = LocalChromeInsets.current
  RecomposeProbe.hit("VirtualList")
  // The list's ends keep clear of the chrome. The foot is read when the list is measured (not while composing), so a bottom toolbar that
  // grows or rides the keyboard moves the list's end without recomposing its rows.
  val chromePadding = remember(chrome, listDensity, headerContent == null) {
    ChromePadding(if (headerContent == null) chrome.top - chrome.underlay else chrome.top, chrome, listDensity)
  }
  // The floating view hangs at the stack's line for this list ([StackState.line]): under its pinned row, under a row that is top content.
  FloatingOverList(floatingContent, state, source) {
  GlassLazyColumn(
    modifier.fillMaxSize().then(prefetch?.viewportModifier() ?: Modifier),
    state = state,
    // Under an overlaid top toolbar the first content starts at the screen's top: the list's header item is
    // drawn risen by the underlay (and takes that much less room), so the padding, where a sticky
    // row pins, stays below the whole top toolbar; without a header item, the padding is the rest.
    contentPadding = chromePadding,
    reverseLayout = fromEnd,
  ) {
    if (fromEnd) {
      // Laid out from the foot: the rows newest first, each with its own index; the footer under them and the header over them.
      if (footerContent != null) item(key = LIST_FOOTER, contentType = LIST_FOOTER) { footerContent() }
      if (items.isEmpty() && emptyState != null) item(key = LIST_EMPTY, contentType = LIST_EMPTY) { emptyState() }
      val last = items.size - 1
      itemsIndexed(items.asReversed(), key = { _, item -> item.id }, contentType = { i, item -> contentType?.invoke(last - i, item) ?: 0 }) { i, item ->
        row(VirtualListRow(item, (last - i).toLong()))
      }
      if (headerContent != null) item(key = LIST_HEADER, contentType = LIST_HEADER) { headerContent() }
      return@GlassLazyColumn
    }
    if (largeTitle != null) item(key = LIST_LARGE_TITLE, contentType = LIST_LARGE_TITLE) { largeTitle() }
    if (headerContent != null) {
      item(key = LIST_HEADER, contentType = LIST_HEADER) {
        val rise = chrome.underlay
        if (rise > 0.dp) {
          Box(
            Modifier.layout { measurable, constraints ->
              val placeable = measurable.measure(constraints)
              val by = rise.roundToPx().coerceAtMost(placeable.height)
              layout(placeable.width, placeable.height - by) { placeable.place(0, -by) }
            },
          ) { headerContent() }
        } else if (sticky.firstOrNull() == 0 && screenStack?.edge == StackEdge.inset) {
          // A leading tray and the first visible pin share the toolbar's surface.
          Box(Modifier.fillMaxWidth().drawBehind {
            if (screenStack.state(this).live >= 0) drawRect(groupSurface, alpha = 0.65f)
          }) { headerContent() }
        } else {
          headerContent()
        }
      }
    }
    if (items.isEmpty() && emptyState != null) item(key = LIST_EMPTY, contentType = LIST_EMPTY) { emptyState() }
    // The rows as runs between the sticky ones, each run one interval of the lazy list.
    var from = 0
    for (at in sticky + items.size) {
      if (at > from) {
        val start = from
        itemsIndexed(items.subList(from, at), key = { _, item -> item.id }, contentType = { i, item -> contentType?.invoke(start + i, item) ?: 0 }) { i, item ->
          // A row a view in which says it is top content for the floating view (`.floatingContentAnchor()`) joins the stack by its key.
          if (floatingContent == null) row(VirtualListRow(item, (start + i).toLong()))
          else androidx.compose.runtime.CompositionLocalProvider(
            LocalFloatingAnchorRow provides remember(source, state, item.id) { FloatingAnchorRow(source, state, item.id.toString(), start + i) },
          ) {
            row(VirtualListRow(item, (start + i).toLong()))
          }
        }
      }
      if (at < items.size) {
        val item = items[at]
        val key = item.id
        stickyHeader(key = key, contentType = LIST_STICKY) {
          // Compose pins a sticky row at the viewport's top edge, over the list's top padding:
          // moved down by as much as it is pinned above the content's start, it pins below the
          // floating header, as Bloom's sticky rows do (read in the layer: no recomposition). A pinned row is the screen's strip: drawn on the surface it sits on, as
          // the DOM draws it, so the rows that scroll under it never show through and no screen paints its own.
          // Above the rows that scroll under it: moved down in its layer, it covers the rows laid out after it, which Compose draws after
          // it (a pinned post's "Pinned" line showed over a profile's tab strip). The strip is the list's own layer, as the DOM's sticky row is:
          // over every row whatever level a row asks for (`.zIndex(n)`, a focused row's 1, which tied with the strip's and drew over it), and
          // over the content's glass, which the screen's host draws after the content and cuts where the strip is ([pinnedOverContent]).
          // The row is a member of the screen's top chrome stack, where it is in the list's flow (its natural top, also once Compose holds
          // it): its own fill is the stack's while it is the live one (transparent at rest, the surface once rows lie under it, as the toolbar's
          // fill), its surface otherwise; a `Collapsible` that is the row folds it at once ([LocalStackPin]).
          val pin = remember { PinnedRow() }
          val member = remember(source, state, at) {
            val size = intArrayOf(0)
            StackPin(
              order = at,
              flow = { lazyPinFlow(state.layoutInfo, before[0] + at) },
              height = {
                state.layoutInfo.visibleItemsInfo.firstOrNull { it.index == before[0] + at }?.let { size[0] = it.size }
                size[0]
              },
            )
          }
          JoinStack(source, member, content = false)
          Box(
            Modifier.zIndex(PINNED_ROW_LAYER).graphicsLayer {
              val info = state.layoutInfo
              val offset = info.visibleItemsInfo.firstOrNull { it.key == key }?.offset ?: 0
              translationY = (-offset).coerceIn(0, info.beforeContentPadding).toFloat()
            }.pinnedOverContent(LocalContentBackdrop.current, pin).drawBehind {
              drawRect(groupSurface, alpha = screenStack.pinFill(source, member, this))
            },
          ) { CompositionLocalProvider(LocalPinnedRow provides pin, LocalStackPin provides member) { row(VirtualListRow(item, at.toLong())) } }
        }
      }
      from = at + 1
    }
    if (footerContent != null) item(key = LIST_FOOTER, contentType = LIST_FOOTER) { footerContent() }
  }
  }
  }
  if (onEndReached != null) {
    val action by rememberUpdatedState(onEndReached)
    // The list's length the action last ran for: it runs again only once rows were added.
    var ranFor by remember { mutableStateOf(-1) }
    val near by remember(state, endThreshold) {
      derivedStateOf {
        val info = state.layoutInfo
        val last = info.visibleItemsInfo.lastOrNull() ?: return@derivedStateOf false
        val viewport = (info.viewportEndOffset - info.viewportStartOffset).coerceAtLeast(1)
        val shown = info.visibleItemsInfo
        // The rows below the viewport, at the visible rows' mean height.
        val mean = shown.sumOf { it.size }.toDouble() / shown.size
        val belowInView = (last.offset + last.size - info.viewportEndOffset).coerceAtLeast(0)
        val rest = belowInView + (info.totalItemsCount - 1 - last.index) * mean
        rest <= endThreshold * viewport
      }
    }
    LaunchedEffect(near, items.size) {
      if (near && ranFor != items.size) {
        ranFor = items.size
        action()
      }
    }
  }
}

/** The row of a lazy list a view is in, for `.floatingContentAnchor()` to say the row is top content of the list's stack ([StackSource.content]). */
internal class FloatingAnchorRow(
  val source: StackSource,
  val state: androidx.compose.foundation.lazy.LazyListState,
  val key: Any,
  val index: Int,
)

/** The row of the list with a floating view a view is drawn in (none outside such a list). */
internal val LocalFloatingAnchorRow = staticCompositionLocalOf<FloatingAnchorRow?> { null }

/**
 * `.floatingContentAnchor()`: the view's row is top content of the screen's top chrome stack, for the floating view of the list it is in
 * (`.floatingContent`, an "N new posts" pill): the pill hangs from the row's foot while the row is on screen, never over it, and from the
 * pinned row's foot once the row has gone up under it ([StackState.line]). The row joins as it is composed, in the frame the list is measured
 * in, so the first frame has the pill there. Outside such a list it does nothing.
 */
fun Modifier.bloomFloatingContentAnchor(): Modifier = composed {
  val row = LocalFloatingAnchorRow.current
  if (row != null) {
    val pin = remember(row) {
      StackPin(
        order = row.index,
        flow = { row.state.layoutInfo.visibleItemsInfo.firstOrNull { it.key == row.key }?.offset },
        height = { row.state.layoutInfo.visibleItemsInfo.firstOrNull { it.key == row.key }?.size ?: 0 },
      )
    }
    JoinStack(row.source, pin, content = true)
  }
  Modifier
}

/**
 * `.floatingContent(v)` over a lazy list: [floating] hangs at the stack's line for the list ([StackState.line], the web's and iOS's rule): from
 * the line where a sticky row pins (the list's top padding, the top toolbar's foot), under the list's live pinned row wherever it is on screen
 * (a profile's tab strip: under it where it sits in the flow, under it once it is held), never over it, and under a row that is top content
 * while that row is on screen; centred. It is no item of the list: it takes no room, has no fill and docks nothing, so the toolbar keeps its
 * floating look and only the view's own surface shows (an "N new posts" pill). Where it rests is read when it is placed, from the layout the
 * list already has, so the scroll recomposes nothing. Without [floating] the list is drawn alone.
 */
@Composable @androidx.compose.ui.UiComposable
private fun FloatingOverList(
  floating: (@Composable () -> Unit)?,
  state: androidx.compose.foundation.lazy.LazyListState,
  source: StackSource,
  list: @Composable () -> Unit,
) {
  if (floating == null) {
    list()
    return
  }
  val stack = LocalChromeStack.current
  Box(Modifier.fillMaxSize()) {
    list()
    Box(
      Modifier.fillMaxWidth().layout { measurable, constraints ->
        val placeable = measurable.measure(constraints.copy(minHeight = 0))
        val line = stackState(stack, source, this).line.let { kotlin.math.round(it).toInt() }
        layout(placeable.width, placeable.height) { placeable.place(0, state.layoutInfo.beforeContentPadding + line) }
      },
      contentAlignment = Alignment.TopCenter,
    ) { floating() }
  }
}

/**
 * A paging `VirtualList` (`.scrollTargetBehavior(.paging)`): [PagedList], each row a page the
 * list's height, keyed by the items' ids, one page per fling (React Native's `pagingEnabled`,
 * Bloom's `ScreenPager`). The pages beside the one in front are composed and laid out ahead, as
 * `ScreenPager`'s FlatList windows them, and the pages two away are composed at rest. `.scrollPosition(id:)` ([position]) is written with
 * the id of the page the pager settles on, and a page whose id the app writes is scrolled to.
 * `.onEndReached` runs once the settled page is within `endThreshold` pages of the end, once for
 * each length of the list.
 */
@Composable @androidx.compose.ui.UiComposable
private fun <T : Identifiable> PagingList(
  items: List<T>,
  modifier: Modifier,
  position: so.oxy.bloom.std.Binding<String?>?,
  onEndReached: (() -> Unit)?,
  endThreshold: Double,
  row: @Composable (VirtualListRow<T>) -> Unit,
) {
  // No pager until the list has a height: a host laid out at zero first (an island before React
  // Native sizes it) would give every page no height, and the pager would settle on the last one.
  // Bloom's ScreenPager waits for its height the same way.
  androidx.compose.foundation.layout.BoxWithConstraints(modifier.fillMaxSize()) {
    if (constraints.hasBoundedHeight && constraints.maxHeight > 0) {
      SizedPagingList(items, position, onEndReached, endThreshold, row)
    }
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun <T : Identifiable> SizedPagingList(
  items: List<T>,
  position: so.oxy.bloom.std.Binding<String?>?,
  onEndReached: (() -> Unit)?,
  endThreshold: Double,
  row: @Composable (VirtualListRow<T>) -> Unit,
) {
  val state = remember { PagingState() }
  val latest by rememberUpdatedState(items)
  val write by rememberUpdatedState(position)
  // The id the list last settled on or scrolled to: a write of it back is the list's own.
  val settled = remember { arrayOfNulls<String>(1) }
  LaunchedEffect(state) {
    androidx.compose.runtime.snapshotFlow { state.settledPage }.collect { page ->
      val id = latest.getOrNull(page)?.id?.toString() ?: return@collect
      if (id != settled[0]) {
        settled[0] = id
        write?.set?.invoke(id)
      }
    }
  }
  val target = position?.value
  LaunchedEffect(target, items.size) {
    if (target == null || target == settled[0]) return@LaunchedEffect
    val page = latest.indexOfFirst { it.id.toString() == target }
    if (page >= 0) {
      settled[0] = target
      state.animateScrollToPage(page)
    }
  }
  PagedList(items, state, Modifier.fillMaxSize(), row)
  if (onEndReached != null) {
    val action by rememberUpdatedState(onEndReached)
    var ranFor by remember { mutableStateOf(-1) }
    val near by remember(state, endThreshold) {
      derivedStateOf { state.pageCount - 1 - state.settledPage <= kotlin.math.ceil(endThreshold).toInt() }
    }
    LaunchedEffect(near, items.size) {
      if (near && ranFor != items.size) {
        ranFor = items.size
        action()
      }
    }
  }
}

// A list's slot items' keys: no row's id (a `String` or a number) is one of them.
/** `.defaultScrollAnchor(…)`: where a list starts, its top (the default) or its end (`bottom`, a conversation). */
enum class ScrollAnchor { top, bottom }

private const val LIST_HEADER = "\u0000bloom:header"
private const val LIST_LARGE_TITLE = "\u0000bloom:largeTitle"
private const val LIST_FOOTER = "\u0000bloom:footer"
private const val LIST_EMPTY = "\u0000bloom:empty"
private const val LIST_STICKY = "\u0000bloom:sticky"
/** A pinned row's level among the list's rows: over any a row asks for, as the DOM's rows are each their own stacking context under it. */
private const val PINNED_ROW_LAYER = Float.MAX_VALUE

/**
 * What a list's row is handed: the item and its index (as the TypeScript runtime's FlashList row). Equal when both are, and stable, so a
 * row handed an equal one again is skipped (see [KeyedRow]).
 */
@androidx.compose.runtime.Immutable
data class VirtualListRow<T>(val item: T, val index: Long)

// ---- text and images -----------------------------------------------------------------

/**
 * A text's type: Bloom's body step (14/20), which a ramp font replaces; a size rung
 * (`.font(.md)`) writes only the size, as the TypeScript runtime's `textStyle` does, so the line
 * is the face's own, laid out as React Native's Text lays it out on Android (`includeFontPadding`,
 * the face's ascent and descent plus its padding), unless `.leading()` sets it. A set line
 * height is every line's whole height, as React Native draws it.
 */
/** A text's face, the spec's `fontFamily` (`.font(.display)`): its size stays the `.font` it is written with. */
enum class TextFace { display, mono, systemMono, hand }

/** The style in [face]: the family marker [BloomFonts.of] draws. */
fun androidx.compose.ui.text.TextStyle.inFace(face: TextFace): androidx.compose.ui.text.TextStyle = copy(
  fontFamily = when (face) {
    TextFace.display -> BloomFonts.displayFace
    TextFace.mono, TextFace.systemMono -> androidx.compose.ui.text.font.FontFamily.Monospace
    TextFace.hand -> BloomFonts.handFace
  },
)

/** `.font("48")`: a size of the spec's scale written as its number, in points. */
fun fontOfSize(points: Double): androidx.compose.ui.text.TextStyle =
  androidx.compose.ui.text.TextStyle(fontSize = points.sp)

/** `.leading("48px")`: a line height of the spec's scale written as its number, in points. */
fun leadingOf(points: Double): androidx.compose.ui.unit.TextUnit = points.sp

@Composable @androidx.compose.ui.UiComposable
internal fun textStyleOf(
  font: androidx.compose.ui.text.TextStyle,
  leading: androidx.compose.ui.unit.TextUnit,
): androidx.compose.ui.text.TextStyle {
  val unspecified = androidx.compose.ui.unit.TextUnit.Unspecified
  var style = Font.body.merge(font)
  if (font.lineHeight == unspecified) style = style.copy(lineHeight = unspecified)
  if (leading != unspecified) style = style.copy(lineHeight = leading)
  // Compose otherwise scales the sp ratio between line height and font size.
  // Android scales them independently on its nonlinear accessibility curve.
  if (style.lineHeight.isSp && style.fontSize.isSp && style.fontSize.value > 0f) {
    val density = LocalDensity.current
    val relative = with(density) { (style.lineHeight.toPx() / style.fontSize.toPx()).em }
    style = style.copy(lineHeight = relative)
  }
  style = if (style.lineHeight == unspecified) {
    @Suppress("DEPRECATION")
    style.copy(platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = true))
  } else {
    // React Native's CustomLineHeightSpan: every line, the first and the last too, is the whole
    // line height, its extra split evenly above and below the glyphs. Compose's default trims it
    // off the first line's top and the last line's bottom (a single line at 20 was 18 tall).
    style.copy(
      lineHeightStyle = androidx.compose.ui.text.style.LineHeightStyle(
        androidx.compose.ui.text.style.LineHeightStyle.Alignment.Center,
        androidx.compose.ui.text.style.LineHeightStyle.Trim.None,
      ),
    )
  }
  return style
}

/**
 * [style] at React Native's text size: a whole number of pixels, the font's size rounded UP
 * (`TextAttributeProps.setFontSize`: `ceil(toPixelFromSP(size))`, the system's font scale applied
 * first). A title-2 at font scale 1.15 on a 2.625 screen is 61 px there, not 60.375, so its line is
 * 1% wider (the display banner measured 667 against React Native's 676 px). A letter spacing in em
 * keeps its pixels; an unspecified line height is the face's own at the whole size, as React
 * Native's is.
 *
 * A set line height is React Native's line box ([rnLineBox]), whatever the font's rounding: Compose
 * keeps an sp line height in proportion to the scaled font once the font scale is on Android 14's
 * curve (`resolveLineHeightInPx`, above 1.05), so the rounded-up font grew it too (the Profile
 * stat labels' 18 sp line box was 54 px against React Native's 52 on the 8a at 1.15).
 *
 * A line box under the face's own height ([shrunkLines]) is that box on the first and last lines
 * too, as React Native's `CustomLineHeightSpan` cuts them: Compose's fixed mode pads a shrunk first
 * line's top and last line's bottom back to the face's (`getLineHeightPaddings`), so the stat
 * labels' 52 px box at a 44 px Inter (54 px of ascent and descent) came out at 54.
 *
 * A style that names no face is set in Bloom's sans ([BloomFonts]), as every React Native text of
 * Bloom's is: the runtime's own labels (a button's, a tab's, a row's) were drawn in the platform's
 * Roboto, narrower than Inter ("Create account" 324 px against React Native's 347 on the 8a).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun wholePx(text: androidx.compose.ui.text.TextStyle): androidx.compose.ui.text.TextStyle {
  val sans = if (text.fontFamily == null) BloomFonts.sans() else null
  val density = androidx.compose.ui.platform.LocalDensity.current
  val fonts = androidx.compose.ui.platform.LocalFontFamilyResolver.current
  // Worked out once per text and style, not on every recomposition: a fling composes many rows.
  return androidx.compose.runtime.remember(text, sans, density, fonts) { wholePxOf(text, sans, density, fonts) }
}

private fun wholePxOf(
  text: androidx.compose.ui.text.TextStyle,
  sans: androidx.compose.ui.text.font.FontFamily?,
  density: androidx.compose.ui.unit.Density,
  fonts: androidx.compose.ui.text.font.FontFamily.Resolver,
): androidx.compose.ui.text.TextStyle {
  val style = if (sans != null) text.copy(fontFamily = sans) else text
  val size = style.fontSize
  if (!size.isSp) return style
  val px = with(density) { size.toPx() }
  val whole = kotlin.math.ceil(px)
  if (whole <= 0f) return style
  val box = rnLineBox(style.lineHeight, size, density)
  val lineHeight = if (box > 0f) {
    // Compose ceils the line height too (`LineHeightStyleSpan`): a hundredth under the box keeps
    // the float product of the em and the font's pixels from rounding up past it.
    androidx.compose.ui.unit.TextUnit((box - .01f) / whole, androidx.compose.ui.unit.TextUnitType.Em)
  } else {
    style.lineHeight
  }
  val sized = if (whole == px) {
    if (lineHeight == style.lineHeight) style else style.copy(lineHeight = lineHeight)
  } else {
    // An em letter spacing keeps its pixels: React Native's tracking is points worked out from the
    // size before rounding (`resolveFont`'s `ofSize`), so it does not grow with the whole size.
    val spacing = style.letterSpacing
    style.copy(
      fontSize = with(density) { whole.toSp() },
      letterSpacing = if (spacing.isEm) androidx.compose.ui.unit.TextUnit(spacing.value * px / whole, androidx.compose.ui.unit.TextUnitType.Em) else spacing,
      lineHeight = lineHeight,
    )
  }
  return if (box > 0f) shrunkLines(sized, box, whole, fonts) else sized
}

/**
 * [style] with its every line [box] pixels tall when that is under the face's own line at [px]
 * (its ascent and descent, `Paint.getFontMetricsInt`), as React Native's `CustomLineHeightSpan`
 * draws a line height smaller than the font: the first line's top and the last line's bottom are
 * cut too. Compose's fixed mode pads them back to the face's (`LineHeightStyleSpan`'s
 * `firstAscentDiff`, `TextLayout.getLineHeightPaddings`); its tight mode, trimmed at both ends,
 * keeps them at the box. A box at or over the face's line keeps [textStyleOf]'s untrimmed style,
 * its extra split above and below every line.
 */
private fun shrunkLines(
  style: androidx.compose.ui.text.TextStyle,
  box: Float,
  px: Float,
  fonts: androidx.compose.ui.text.font.FontFamily.Resolver,
): androidx.compose.ui.text.TextStyle {
  val lines = style.lineHeightStyle ?: return style
  if (lines.trim != androidx.compose.ui.text.style.LineHeightStyle.Trim.None) return style
  if (box >= faceLine(style, px, fonts)) return style
  return style.copy(
    lineHeightStyle = androidx.compose.ui.text.style.LineHeightStyle(
      lines.alignment,
      androidx.compose.ui.text.style.LineHeightStyle.Trim.Both,
      androidx.compose.ui.text.style.LineHeightStyle.Mode.Tight,
    ),
  )
}

private data class FaceKey(
  val family: androidx.compose.ui.text.font.FontFamily?,
  val weight: androidx.compose.ui.text.font.FontWeight?,
  val style: androidx.compose.ui.text.font.FontStyle?,
  val px: Float,
)

/**
 * The faces' lines, a few dozen at most (a face and a size each). Keyed by the style's font, never
 * by the resolved Typeface: a key holding a Typeface would keep every face the resolver reloads
 * (and its font file's native memory) alive.
 */
private val faceLines = android.util.LruCache<FaceKey, Int>(64)

/** The face's own line at [px], in whole pixels: its descent less its ascent, as a line measures it. */
private fun faceLine(style: androidx.compose.ui.text.TextStyle, px: Float, fonts: androidx.compose.ui.text.font.FontFamily.Resolver): Int {
  val key = FaceKey(style.fontFamily, style.fontWeight, style.fontStyle, px)
  faceLines.get(key)?.let { return it }
  val face = runCatching {
    fonts.resolve(
      style.fontFamily,
      style.fontWeight ?: androidx.compose.ui.text.font.FontWeight.Normal,
      style.fontStyle ?: androidx.compose.ui.text.font.FontStyle.Normal,
      style.fontSynthesis ?: androidx.compose.ui.text.font.FontSynthesis.All,
    ).value as? android.graphics.Typeface
  }.getOrNull()
  val metrics = android.graphics.Paint().apply { typeface = face; textSize = px }.fontMetricsInt
  return (metrics.descent - metrics.ascent).also { faceLines.put(key, it) }
}

/**
 * React Native's line box for a set line height, in whole pixels (0 when none is set): the line
 * height in sp put through the device's font scale on its own (`PixelUtil.toPixelFromSP`, Android
 * 14's curve included) and rounded up (`CustomLineHeightSpan`: `ceil(height)`). An em line height
 * (`.leading(.snug)`) is the points React Native is given for it, the em of the size in sp.
 */
internal fun rnLineBox(
  line: androidx.compose.ui.unit.TextUnit,
  size: androidx.compose.ui.unit.TextUnit,
  density: androidx.compose.ui.unit.Density,
): Float {
  val sp = when {
    line.isSp -> line.value
    line.isEm && size.isSp -> line.value * size.value
    else -> return 0f
  }
  if (sp <= 0f) return 0f
  return kotlin.math.ceil(with(density) { androidx.compose.ui.unit.TextUnit(sp, androidx.compose.ui.unit.TextUnitType.Sp).toPx() })
}

/**
 * `.textShadow(token)`: a shadow under the glyphs, as React Native's `textShadowColor`,
 * `textShadowOffset` and `textShadowRadius` draw it: the offset and the blur in points.
 */
class TextShadowSpec(val argb: Long, val x: Float, val y: Float, val radius: Float) {
  fun shadow(density: Float) = androidx.compose.ui.graphics.Shadow(
    color = Color(argb),
    offset = Offset(x * density, y * density),
    blurRadius = radius * density,
  )
}

/** Points of letter spacing as Compose's text unit: an sp, which is the DOM's px at the default font scale. */
internal fun Double.trackingSp(): androidx.compose.ui.unit.TextUnit =
  androidx.compose.ui.unit.TextUnit(toFloat(), androidx.compose.ui.unit.TextUnitType.Sp)

/**
 * `Text(…)`: Bloom's `Text` in Bloom's sans face, at its type (`textStyleOf`); then `.weight()`
 * over it, as the TypeScript runtime's `textStyle` writes them. `.tracking()` (a [Tracking], in em
 * of the text's size) replaces the type's own letter spacing, as React Native's `letterSpacing`.
 */
@Composable @androidx.compose.ui.UiComposable
fun Text(
  text: String,
  // What a view around it hands it (`BloomTextTraits`, a control's label type) where it names none.
  font: androidx.compose.ui.text.TextStyle = LocalLabelType.current?.first ?: Font.body,
  weight: androidx.compose.ui.text.font.FontWeight? = LocalLabelType.current?.second,
  leading: androidx.compose.ui.unit.TextUnit = LocalTextTraits.current.leading,
  foreground: Color? = null,
  lines: Long? = null,
  monospacedDigit: Boolean = false,
  textAlign: TextAlignment? = null,
  textShadow: TextShadowSpec? = null,
  textCase: TextCase? = null,
  tracking: Double? = LocalTextTraits.current.tracking,
  // `.link(href)`: Bloom's inline link, the primary ink (its `.foreground()` replaces it) underlined; a tap opens `href`
  // with the platform's opener and it is announced as a link (`bloomLink`). A press of its own (the modifier's) takes
  // the tap in place of the opening.
  link: String? = null,
  modifier: Modifier = Modifier,
  // `.selectable()`: the person can select and copy the text (the DOM's `user-select: text`), Compose's selection.
  selectable: Boolean = false,
  // `.tracking(0.5)`: a letter spacing in points (the DOM's px), in place of an em token.
  trackingPoints: Double? = if (tracking == null) LocalTextTraits.current.trackingPoints else null,
  // `.underline()`: the line under the text (a pressable "Terms" in a paragraph of its own), as a run's.
  underline: Boolean = false,
  // `.italic()`: the face's italic, as a run's.
  italic: Boolean = false,
  // `.strikethrough()`: a line through the text (an earlier price), as a run's.
  strikethrough: Boolean = false,
  // `.wordBreak(.all)`: each line filled before it breaks, inside a word where it must.
  wordBreak: WordBreak? = null,
  // `.textBoxTrim(.cap)`: the text's box from its capitals' top to its baseline (`capTrimmed`).
  textBoxTrim: TextBoxTrim? = null,
  // `.truncation(…)`: where a text cut by `lines` loses its characters (the tail's ellipsis when it says none).
  truncation: Truncation? = null,
  // `.contentTransition(.numeric, value)`: each change of the text rolls in (`RollingText`), up when `value` rose.
  contentTransition: ContentTransition? = null,
  contentTransitionValue: Any? = null,
  // The chain's `.animation` timing, its length and its curve: the roll plays over it, as on the web.
  contentTransitionDuration: Double? = null,
  contentTransitionCurve: List<Double>? = null,
) {
  val color = foreground ?: if (link != null) Colors.primary else currentForeground
  var style = textStyleOf(font, leading).let { it.copy(color = color, fontFamily = BloomFonts.of(it)) }
  val underlined = link != null || underline || LocalUnderline.current
  if (underlined || strikethrough) {
    style = style.copy(
      textDecoration = androidx.compose.ui.text.style.TextDecoration.combine(
        listOfNotNull(
          androidx.compose.ui.text.style.TextDecoration.Underline.takeIf { underlined },
          androidx.compose.ui.text.style.TextDecoration.LineThrough.takeIf { strikethrough },
        ),
      ),
    )
  }
  if (italic) style = style.copy(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic)
  if (tracking != null) style = style.copy(letterSpacing = tracking.em)
  if (trackingPoints != null) style = style.copy(letterSpacing = trackingPoints.trackingSp())
  if (weight != null) style = style.copy(fontWeight = weight)
  if (monospacedDigit) style = style.copy(fontFeatureSettings = "tnum")
  if (textAlign != null) style = style.copy(textAlign = textAlign.compose)
  if (textShadow != null) style = style.copy(shadow = textShadow.shadow(androidx.compose.ui.platform.LocalDensity.current.density))
  if (wordBreak != null) style = wordBreak.apply(style)
  if (contentTransition != null) {
    RollingText(textCase?.apply(text) ?: text, wholePx(style), contentTransition, contentTransitionValue, modifier.bloomLink(link), contentTransitionDuration, contentTransitionCurve)
    return
  }
  val box = if (textBoxTrim != null) capTrimmed(wholePx(style)) else TextAtOwnHeight
  val drawn = @Composable {
    BasicText(
      textCase?.apply(text) ?: text,
      modifier.bloomLink(link).then(box),
      style = wholePx(style),
      maxLines = lines?.toInt() ?: Int.MAX_VALUE,
      overflow = if (lines != null) truncation?.overflow ?: TextOverflow.Ellipsis else TextOverflow.Clip,
      // One line cut where its box ends (`clip`) stays one unbroken line, cut mid-word as the web's `nowrap` line is, never its last
      // word moved to a second line that is not drawn.
      softWrap = !(lines == 1L && truncation == Truncation.clip),
    )
  }
  if (selectable) androidx.compose.foundation.text.selection.SelectionContainer { drawn() } else drawn()
}

/**
 * A run of a [Text] (`Text("a ", Text("b").foregroundStyle(.primary))`): its own colour, weight,
 * decoration, and a link (`href`, opened by the platform) or a press of its own. `font` sizes the
 * run (its weight too when the run sets none); `background` highlights behind its glyphs, as React
 * Native's nested Text's `backgroundColor` does on Android (whose nested Text ignores a radius).
 */
class TextRun(
  val text: String,
  val color: Color? = null,
  val weight: androidx.compose.ui.text.font.FontWeight? = null,
  val underline: Boolean = false,
  val italic: Boolean = false,
  val strike: Boolean = false,
  val href: String? = null,
  val onPress: (() -> Unit)? = null,
  val font: androidx.compose.ui.text.TextStyle? = null,
  val background: Color? = null,
  val monospace: Boolean = false,
  // `Text("now on TV").font(.hand)` inside a text: the run's own face (the spec's `fontFamily`), its size the paragraph's.
  val face: TextFace? = null,
)

/**
 * A text drawn whole in a box shorter than its lines (`HStack { … }.frame(height: 18)` around a
 * line that is 19 tall at the device's font scale). React Native lets a text's lines overflow
 * their box (`overflow: visible`), centred by the row's alignment. Compose measures the text under
 * the box's height and cuts off the last line's descenders. Here the text is measured at its own
 * height and keeps it. A layout taller than its constraints is centred over the space it's given
 * (Compose's placement of an oversized child), so the line overflows the box evenly above and
 * below it, as on React Native, and the box's own size is unchanged. `.clipped()` or a `.corner`
 * on the box still clips.
 */
private val TextAtOwnHeight = Modifier.layout { measurable, constraints ->
  val placeable = measurable.measure(constraints.copy(maxHeight = androidx.compose.ui.unit.Constraints.Infinity))
  layout(placeable.width, placeable.height) { placeable.place(0, 0) }
}

/**
 * `.textBoxTrim(.cap)`: the text's box from its first line's capitals' top to its last line's alphabetic baseline, CSS's
 * `text-box: trim-both cap alphabetic`. The text is laid out at its own height ([TextAtOwnHeight]) and placed so that its first
 * baseline sits the face's cap height ([capHeight]) below the box's top; the box ends at its last baseline. Both are where the
 * text is drawn ([FirstBaseline], [LastBaseline]), so the face's own line, a set line height and Android's font padding above or
 * below the glyphs are all outside the box, and the padding round it spaces the glyphs evenly. The glyphs outside it (a
 * descender, an accent over a capital) draw over the padding, as on the web.
 */
@Composable @androidx.compose.ui.UiComposable
private fun capTrimmed(style: androidx.compose.ui.text.TextStyle): Modifier {
  val density = androidx.compose.ui.platform.LocalDensity.current
  val fonts = androidx.compose.ui.platform.LocalFontFamilyResolver.current
  val size = style.fontSize
  if (!size.isSp) return TextAtOwnHeight
  val px = with(density) { size.toPx() }
  val cap = androidx.compose.runtime.remember(style, px, fonts) { capHeight(style, px, fonts) }
  return androidx.compose.runtime.remember(cap) { capTrim(cap) }
}

/** The box of [capTrimmed] for a face whose capitals are [cap] pixels tall. */
private fun capTrim(cap: Float): Modifier =
  Modifier.layout { measurable, constraints ->
    val placeable = measurable.measure(constraints.copy(minHeight = 0, maxHeight = androidx.compose.ui.unit.Constraints.Infinity))
    val first = placeable[androidx.compose.ui.layout.FirstBaseline]
    val last = placeable[androidx.compose.ui.layout.LastBaseline]
    if (cap <= 0f || first == androidx.compose.ui.layout.AlignmentLine.Unspecified) {
      return@layout layout(placeable.width, placeable.height) { placeable.place(0, 0) }
    }
    val top = kotlin.math.round(first - cap).toInt()
    val lines = if (last == androidx.compose.ui.layout.AlignmentLine.Unspecified) first else last
    layout(
      placeable.width,
      (lines - top).coerceAtLeast(0),
      mapOf<androidx.compose.ui.layout.AlignmentLine, Int>(androidx.compose.ui.layout.FirstBaseline to first - top, androidx.compose.ui.layout.LastBaseline to lines - top),
    ) { placeable.place(0, -top) }
  }

/** The faces' cap heights, a few dozen at most, keyed as [faceLines] are. */
private val capHeights = android.util.LruCache<FaceKey, Float>(64)

/**
 * The face's cap height at [px], in pixels: how far a capital's flat top ("H") rises above the baseline, as the face draws it
 * (its outline's bounds, `Paint.getTextPath`, to a fraction of a pixel; 0 where the face has no outline for it).
 */
private fun capHeight(style: androidx.compose.ui.text.TextStyle, px: Float, fonts: androidx.compose.ui.text.font.FontFamily.Resolver): Float {
  val key = FaceKey(style.fontFamily, style.fontWeight, style.fontStyle, px)
  capHeights.get(key)?.let { return it }
  val face = runCatching {
    fonts.resolve(
      style.fontFamily,
      style.fontWeight ?: androidx.compose.ui.text.font.FontWeight.Normal,
      style.fontStyle ?: androidx.compose.ui.text.font.FontStyle.Normal,
      style.fontSynthesis ?: androidx.compose.ui.text.font.FontSynthesis.All,
    ).value as? android.graphics.Typeface
  }.getOrNull()
  val paint = android.graphics.Paint().apply { typeface = face; textSize = px }
  val outline = android.graphics.Path()
  paint.getTextPath("H", 0, 1, 0f, 0f, outline)
  val bounds = android.graphics.RectF()
  @Suppress("DEPRECATION")
  outline.computeBounds(bounds, true)
  return (-bounds.top).coerceAtLeast(0f).also { capHeights.put(key, it) }
}

/** A `Text` of runs: one paragraph, wrapped and ellipsized as one, each run styled as it says. */
@Composable @androidx.compose.ui.UiComposable
fun Text(
  runs: List<TextRun>,
  // What a view around it hands it (`BloomTextTraits`) where it names none.
  font: androidx.compose.ui.text.TextStyle = LocalTextTraits.current.font ?: Font.body,
  weight: androidx.compose.ui.text.font.FontWeight? = LocalTextTraits.current.weight,
  leading: androidx.compose.ui.unit.TextUnit = LocalTextTraits.current.leading,
  foreground: Color? = null,
  lines: Long? = null,
  monospacedDigit: Boolean = false,
  textAlign: TextAlignment? = null,
  textShadow: TextShadowSpec? = null,
  textCase: TextCase? = null,
  tracking: Double? = LocalTextTraits.current.tracking,
  // `.link(href)`: Bloom's inline link, the primary ink (its `.foreground()` replaces it) underlined; a tap opens `href`
  // with the platform's opener and it is announced as a link (`bloomLink`). A press of its own (the modifier's) takes
  // the tap in place of the opening.
  link: String? = null,
  modifier: Modifier = Modifier,
  trackingPoints: Double? = if (tracking == null) LocalTextTraits.current.trackingPoints else null,
  // `.italic()` on the whole text: every run in the face's italic.
  italic: Boolean = false,
  wordBreak: WordBreak? = null,
  textBoxTrim: TextBoxTrim? = null,
  // `.truncation(…)`: where a text cut by `lines` loses its characters (the tail's ellipsis when it says none).
  truncation: Truncation? = null,
  // `.selectable()`: the person can select and copy the runs (a line of code), Compose's selection, as a plain text's.
  selectable: Boolean = false,
) {
  val color = foreground ?: if (link != null) Colors.primary else currentForeground
  var style = textStyleOf(font, leading).let { it.copy(color = color, fontFamily = BloomFonts.of(it)) }
  if (link != null) style = style.copy(textDecoration = androidx.compose.ui.text.style.TextDecoration.Underline)
  if (italic) style = style.copy(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic)
  if (tracking != null) style = style.copy(letterSpacing = tracking.em)
  if (trackingPoints != null) style = style.copy(letterSpacing = trackingPoints.trackingSp())
  if (weight != null) style = style.copy(fontWeight = weight)
  if (monospacedDigit) style = style.copy(fontFeatureSettings = "tnum")
  if (textAlign != null) style = style.copy(textAlign = textAlign.compose)
  if (textShadow != null) style = style.copy(shadow = textShadow.shadow(androidx.compose.ui.platform.LocalDensity.current.density))
  if (wordBreak != null) style = wordBreak.apply(style)
  val uri = androidx.compose.ui.platform.LocalUriHandler.current
  // The faces the runs name, loaded here (from the app's assets) and handed to the spans.
  val hand = if (runs.any { it.face == TextFace.hand }) BloomFonts.hand() else null
  val display = if (runs.any { it.face == TextFace.display }) BloomFonts.display() else null
  val text = androidx.compose.runtime.remember(runs, hand, display) {
    androidx.compose.ui.text.buildAnnotatedString {
      for (run in runs) {
        val family = when (run.face) {
          TextFace.hand -> hand
          TextFace.display -> display
          TextFace.mono, TextFace.systemMono -> androidx.compose.ui.text.font.FontFamily.Monospace
          null -> if (run.monospace) androidx.compose.ui.text.font.FontFamily.Monospace else null
        }
        val span = androidx.compose.ui.text.SpanStyle(
          color = run.color ?: Color.Unspecified,
          fontSize = run.font?.fontSize ?: androidx.compose.ui.unit.TextUnit.Unspecified,
          fontWeight = run.weight ?: run.font?.fontWeight,
          fontFamily = family,
          background = run.background ?: Color.Unspecified,
          fontStyle = if (run.italic) androidx.compose.ui.text.font.FontStyle.Italic else null,
          textDecoration = androidx.compose.ui.text.style.TextDecoration.combine(
            listOfNotNull(
              androidx.compose.ui.text.style.TextDecoration.Underline.takeIf { run.underline },
              androidx.compose.ui.text.style.TextDecoration.LineThrough.takeIf { run.strike },
            ),
          ),
        )
        val press = run.onPress ?: run.href?.let { href -> { runCatching { uri.openUri(href) }; Unit } }
        if (press != null) {
          withLink(androidx.compose.ui.text.LinkAnnotation.Clickable(run.text) { press() }) {
            withStyle(span) { append(textCase?.apply(run.text) ?: run.text) }
          }
        } else {
          withStyle(span) { append(textCase?.apply(run.text) ?: run.text) }
        }
      }
    }
  }
  val box = if (textBoxTrim != null) capTrimmed(wholePx(style)) else TextAtOwnHeight
  val drawn = @Composable {
    BasicText(
      text,
      modifier.bloomLink(link).then(box),
      style = wholePx(style),
      maxLines = lines?.toInt() ?: Int.MAX_VALUE,
      overflow = if (lines != null) truncation?.overflow ?: TextOverflow.Ellipsis else TextOverflow.Clip,
      // One line cut where its box ends (`clip`) stays one unbroken line, cut mid-word as the web's `nowrap` line is, never its last
      // word moved to a second line that is not drawn.
      softWrap = !(lines == 1L && truncation == Truncation.clip),
    )
  }
  if (selectable) androidx.compose.foundation.text.selection.SelectionContainer { drawn() } else drawn()
}

/**
 * Bloom's faces: `sans` is Inter, the face Bloom's `Text` names, from the app's assets
 * (`fonts/Inter.ttf`, which `bloom build` ships), at the weights the text asks for; the
 * platform's face where the app has none.
 */
object BloomFonts {
  @Volatile private var loaded: androidx.compose.ui.text.font.FontFamily? = null
  @Volatile private var display: androidx.compose.ui.text.font.FontFamily? = null
  @Volatile private var hand: androidx.compose.ui.text.font.FontFamily? = null

  /**
   * The family a display step of the ramp carries (`Font.title2Bold`, `Font.largeTitle`…): a
   * marker [of] draws as BlomusModernus. Bloom sets `large-title-*`, `display-*` and
   * `title-1/2/3-*` in its display face (`Typography.tsx`'s `isDisplayVariant`).
   */
  val displayFace: androidx.compose.ui.text.font.FontFamily =
    androidx.compose.ui.text.font.FontFamily(android.graphics.Typeface.create("bloom-display", android.graphics.Typeface.NORMAL))

  /**
   * The family `.font(.hand)` carries: a marker (the platform's generic cursive family) [of] draws as Caveat, the
   * handwritten face (`hand`, the spec's `fontFamily`).
   */
  val handFace: androidx.compose.ui.text.font.FontFamily = androidx.compose.ui.text.font.FontFamily.Cursive

  @Composable
  @androidx.compose.runtime.ReadOnlyComposable
  fun sans(): androidx.compose.ui.text.font.FontFamily {
    loaded?.let { return it }
    val context = androidx.compose.ui.platform.LocalContext.current
    return load(context).also { loaded = it }
  }

  /**
   * The face [style] is drawn in: Bloom's display face for a display step, the monospace one it names, the handwritten one
   * (`.font(.hand)`), Inter for the rest.
   */
  @Composable
  fun of(style: androidx.compose.ui.text.TextStyle): androidx.compose.ui.text.font.FontFamily = when (style.fontFamily) {
    displayFace -> display()
    androidx.compose.ui.text.font.FontFamily.Monospace -> androidx.compose.ui.text.font.FontFamily.Monospace
    handFace -> hand()
    else -> sans()
  }

  /**
   * Caveat, Bloom's handwritten face (`.font(.hand)`), from the app's assets (`fonts/Caveat-Variable.ttf`, which
   * `bloom build` ships): one variable file whose `wght` axis spans 400 to 700, one face per weight as Inter's, so a bold
   * run is Caveat Bold. With none in the assets, the platform's cursive face.
   */
  @Composable
  fun hand(): androidx.compose.ui.text.font.FontFamily {
    hand?.let { return it }
    val assets = androidx.compose.ui.platform.LocalContext.current.applicationContext.assets
    val path = "fonts/Caveat-Variable.ttf"
    if (runCatching { assets.open(path).close() }.isFailure) return androidx.compose.ui.text.font.FontFamily.Cursive
    return androidx.compose.ui.text.font.FontFamily(
      HAND_WEIGHTS.map { w ->
        androidx.compose.ui.text.font.Font(
          path,
          assets,
          androidx.compose.ui.text.font.FontWeight(w),
          variationSettings = androidx.compose.ui.text.font.FontVariation.Settings(
            androidx.compose.ui.text.font.FontVariation.weight(w),
          ),
        )
      },
    ).also { hand = it }
  }

  /**
   * BlomusModernus, its Regular (400) and Bold (700) cuts as one family, so a weight picks the cut
   * as CSS font matching does (`fonts/display-face.ts`): above 500 the Bold, 500 and below the
   * Regular, never a synthesized bold of the Regular. With no display face in the app's assets
   * (`fonts/BlomusModernus-Regular.ttf`, `-Bold.ttf`), Inter.
   */
  @Composable
  fun display(): androidx.compose.ui.text.font.FontFamily {
    display?.let { return it }
    val context = androidx.compose.ui.platform.LocalContext.current
    val assets = context.applicationContext.assets
    val regular = "fonts/BlomusModernus-Regular.ttf"
    val bold = "fonts/BlomusModernus-Bold.ttf"
    val present = listOf(regular, bold).all { runCatching { assets.open(it).close() }.isSuccess }
    if (!present) return sans()
    return androidx.compose.ui.text.font.FontFamily(
      androidx.compose.ui.text.font.Font(regular, assets, androidx.compose.ui.text.font.FontWeight.Normal),
      androidx.compose.ui.text.font.Font(bold, assets, androidx.compose.ui.text.font.FontWeight.Bold),
    ).also { display = it }
  }

  private fun load(context: android.content.Context): androidx.compose.ui.text.font.FontFamily {
    val assets = context.applicationContext.assets
    // The file the app packs (`App(fonts:)`): Bloom's own name for the variable face, or the plain one.
    val path = listOf("fonts/InterVariable.ttf", "fonts/Inter.ttf").firstOrNull { runCatching { assets.open(it).close() }.isSuccess }
      ?: return androidx.compose.ui.text.font.FontFamily.Default
    // The file is Inter's variable face (Bloom's `InterVariable.ttf`, which React Native loads
    // as `Inter`): one face per weight, each the file at that `wght`, so a bold run is Inter Bold
    // (its own outlines and wider advances, as on React Native) and never a regular face
    // thickened by the platform. A weight between them takes the nearest, as Android's does.
    return androidx.compose.ui.text.font.FontFamily(
      INTER_WEIGHTS.map { w ->
        val weight = androidx.compose.ui.text.font.FontWeight(w)
        androidx.compose.ui.text.font.Font(
          path,
          assets,
          weight,
          variationSettings = androidx.compose.ui.text.font.FontVariation.Settings(
            androidx.compose.ui.text.font.FontVariation.weight(w),
          ),
        )
      },
    )
  }

  /** Inter's named weights (Thin to Black), the instances its `wght` axis spans. */
  private val INTER_WEIGHTS = intArrayOf(100, 200, 300, 400, 500, 600, 700, 800, 900).toList()

  /** Caveat's weights, the span of its `wght` axis. */
  private val HAND_WEIGHTS = intArrayOf(400, 500, 600, 700).toList()

}

/** A glyph: SVG path data in a view box, filled or stroked. */
open class IconData(val paths: List<String>, val width: Float, val height: Float, val stroke: Float?) {
  val parsed: List<Path> by lazy { paths.map { PathParser().parsePathString(it).toPath() } }
}

/** `Icon(.name).size(sizes.iconSize.mark)`: a glyph at an app's own icon size (a `defineTokens` `iconSize`, in points). */
@Composable @androidx.compose.ui.UiComposable
fun Icon(icon: IconData, size: Dp, foreground: Color? = null, modifier: Modifier = Modifier, label: String? = null) {
  androidx.compose.runtime.CompositionLocalProvider(LocalIconSize provides size) { Icon(icon, null, foreground, modifier, label) }
}

/**
 * `Icon(.name)`: a glyph of Bloom's set; `.label("…")` is what a screen reader says for it. Its size is its own (`.size(.lg)`) when it names one; else the
 * control's glyph size in scope ([LocalIconSize]: a toolbar's control, an icon-only button's rung, `iconButtonGlyph`), else `sm` (16). As on the DOM, where
 * an icon's own `--bl-icon` wins over its button's.
 */
@Composable @androidx.compose.ui.UiComposable
fun Icon(icon: IconData, size: IconSize? = null, foreground: Color? = null, modifier: Modifier = Modifier, label: String? = null) {
  val color = foreground ?: currentForeground
  @Suppress("NAME_SHADOWING")
  val modifier = if (label == null) modifier else modifier.semantics { contentDescription = label }
  val side = size?.dp ?: LocalIconSize.current ?: IconSize.sm.dp
  if (icon is PaintedIcon) {
    icon.Draw(side, modifier)
    return
  }
  Canvas(modifier.size(side)) {
    val s = this.size.width / icon.width
    scale(s, s, pivot = Offset.Zero) {
      for (p in icon.parsed) {
        if (icon.stroke != null) drawPath(p, color, style = Stroke(width = icon.stroke)) else drawPath(p, color)
      }
    }
  }
}

/** What a traced mark keeps between compositions: where it stands, and the pull a refresh started from. */
private class TraceHolder {
  var state: TraceState = TraceState.Rest
  var pulled = 0f
  var looping = false
}

/**
 * `SVGIcon("M…", "0 0 24 24")`: a vector mark (a brand, a logo) as path data in a view box, filled with the foreground (`.foreground(…)` tints it), as large as its frame:
 * the box's own shape, so `.frame(height: …)` sets the width. It scales to fit, centred, as the DOM's `<svg>` does.
 *
 * A mark can be a pull to refresh's indicator, as a logo that draws itself in a feed's toolbar ([traceFrame], the web's `svg-icon.ts`): `.trace(progress)` pulled
 * (the mark gives way to its light track, a dash runs along `.traceStroke`'s stroke from its start and leaves its end at the threshold, the mark coming down
 * and growing with the pull), `.traceLoop(on)` refreshing (the dash runs back and on along the track; turned off, the stroke is drawn in whole and the mark
 * is back with a halo in `.traceAccent`). With animations off it fades with the pull instead, stays light while refreshing and its halo fades.
 */
@Composable @androidx.compose.ui.UiComposable
fun SVGIcon(
  path: String,
  viewBox: String = "0 0 24 24",
  modifier: Modifier = Modifier,
  /** The glyph's colour (`.foregroundStyle`); unspecified, the surrounding foreground. */
  foreground: Color = Color.Unspecified,
  trace: Double? = null,
  traceLoop: Boolean = false,
  traceStroke: String? = null,
  traceWidth: Double? = null,
  traceAccent: Color = Color.Unspecified,
) {
  val parts = viewBox.trim().split(Regex("[ ,]+")).mapNotNull { it.toFloatOrNull() }
  val box = if (parts.size == 4 && parts[2] > 0f && parts[3] > 0f) parts else listOf(0f, 0f, 24f, 24f)
  val parsed = remember(path) { PathParser().parsePathString(path).toPath() }
  val stroke = remember(traceStroke, parsed) { traceStroke?.takeIf { it.isNotBlank() }?.let { PathParser().parsePathString(it).toPath() } ?: parsed }
  val color = if (foreground == Color.Unspecified) currentForeground else foreground
  val accent = if (traceAccent == Color.Unspecified) color else traceAccent
  val context = androidx.compose.ui.platform.LocalContext.current
  val still = remember(context) {
    android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
  }
  // Where it stands, moved by the pull and the refresh as they come (a plain holder: what changes on screen is the clock below).
  val holder = remember { TraceHolder() }
  val nowMs = System.nanoTime() / 1_000_000
  val progress = trace?.takeIf { it.isFinite() }?.coerceIn(0.0, 1.0)?.toFloat()
  if (progress != null) holder.pulled = progress
  if (traceLoop && !holder.looping) holder.state = TraceState.Loop(nowMs, holder.pulled)
  if (!traceLoop && holder.looping) {
    holder.state = TraceState.Done(nowMs)
    holder.pulled = 0f
  }
  holder.looping = traceLoop
  if (holder.state !is TraceState.Loop && holder.state !is TraceState.Done) {
    holder.state = if (progress != null) TraceState.Pull(progress) else TraceState.Rest
  }
  if (holder.state is TraceState.Done && progress != null) holder.state = TraceState.Pull(progress)
  val state = holder.state
  // The clock of a loop or an end, a frame at a time while it moves.
  val clock = remember { androidx.compose.runtime.mutableLongStateOf(nowMs) }
  LaunchedEffect(state, still) {
    clock.longValue = System.nanoTime() / 1_000_000
    while (traceMoving(state, clock.longValue, still)) {
      androidx.compose.runtime.withFrameNanos { clock.longValue = it / 1_000_000 }
    }
    if (state is TraceState.Done && holder.state === state) {
      holder.state = TraceState.Rest
      clock.longValue = System.nanoTime() / 1_000_000
    }
  }
  // Read here, in the composition: a mark drawn inside another's recorded layer (a glass toolbar's title) is drawn again only when it composes.
  val now = clock.longValue
  Canvas(
    modifier.aspectRatio(box[2] / box[3]).graphicsLayer {
      val f = traceFrame(holder.state, now, still)
      translationY = f.drop * size.height
      scaleX = f.scale
      scaleY = f.scale
    },
  ) {
    val f = traceFrame(holder.state, now, still)
    val s = minOf(this.size.width / box[2], this.size.height / box[3])
    val dx = (this.size.width - box[2] * s) / 2f - box[0] * s
    val dy = (this.size.height - box[3] * s) / 2f - box[1] * s
    val round = { w: Float ->
      Stroke(width = w, cap = androidx.compose.ui.graphics.StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round)
    }
    translate(dx, dy) {
      scale(s, s, pivot = Offset.Zero) {
        if (f.halo > 0f) drawPath(parsed, accent, alpha = f.halo, style = round(box[3] * TRACE_HALO * 2))
        if (f.mark > 0f) drawPath(parsed, color, alpha = f.mark)
        val width = (traceWidth?.toFloat() ?: (box[3] * TRACE_WEIGHT))
        if (f.track > 0f) drawPath(stroke, color, alpha = f.track * TRACK_ALPHA, style = round(width))
        if (f.dashed) {
          // The dash along the stroke's contours in turn: each its share of [from, to] of the whole length.
          val measure = android.graphics.PathMeasure(stroke.asAndroidPath(), false)
          val lengths = mutableListOf<Float>()
          do { lengths.add(measure.length) } while (measure.nextContour())
          val total = lengths.sum()
          val out = android.graphics.Path()
          measure.setPath(stroke.asAndroidPath(), false)
          var start = 0f
          for (length in lengths) {
            val a = maxOf(0f, f.dashFrom * total - start)
            val b = minOf(length, f.dashTo * total - start)
            if (b > a) measure.getSegment(a, b, out, true)
            start += length
            if (!measure.nextContour()) break
          }
          drawPath(out.asComposePath(), color, style = round(width))
        }
      }
    }
  }
}

/**
 * Bloom's `IconCircle`: a glyph in the primary ink on the primary-subtle disc, 64 across (52 at
 * `lg`), the glyph at its icon size. A frame from the caller (`.frame(width:height:)`) sizes the disc
 * instead, as the React style does.
 */
@Composable @androidx.compose.ui.UiComposable
fun IconCircle(icon: IconData, size: IconSize = IconSize.xl, modifier: Modifier = Modifier) {
  val side = if (size == IconSize.lg) 52.dp else 64.dp
  Box(modifier.size(side).clip(CircleShape).background(BloomTheme.palette.primarySubtle), contentAlignment = Alignment.Center) {
    Icon(icon, size, Colors.primary)
  }
}

/**
 * `GroupedSectionIcon(.settings).tint(.success)`: a grouped row's leading badge (Bloom's `GroupedSectionIcon`): the tone's solid fill on a 28
 * disc, the glyph (16) in that fill mixed 60% toward black (`mixColors(fill, black, 0.6)`). Decorative: the row it leads names it.
 */
@Composable @androidx.compose.ui.UiComposable
fun GroupedSectionIcon(icon: IconData, tint: Color = Colors.primary, modifier: Modifier = Modifier) {
  val ink = Color.Black.copy(alpha = 0.6f).compositeOver(tint)
  Box(modifier.size(28.dp).clip(CircleShape).background(tint).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
    Icon(icon, IconSize.sm, ink)
  }
}

@Composable @androidx.compose.ui.UiComposable
fun Avatar(
  source: String?,
  // With no `.size`, the spec's default (`avatarDefaultSize`, the web's and iOS's rung).
  size: AvatarSize = avatarDefaultSize,
  modifier: Modifier = Modifier,
  name: String? = null,
  initials: String? = null,
  shape: AvatarShape = AvatarShape.circle,
  // The rendition an id resolves at (Bloom's `Avatar` `variant`, `thumb` by default).
  variant: String = "thumb",
  // `.tint(.blue)`: the initials disc's tint; derived from the name when not set.
  tint: AvatarColor? = null,
  // Bloom's verified mark at the bottom trailing corner (`.verified()`).
  verified: Boolean = false,
  // `.live()`: the live ring, and the LIVE pill unless `liveBadge(false)`.
  live: Boolean? = false,
  liveBadge: Boolean = true,
) = Avatar(source, size.dp, modifier, name, initials, shape, variant, tint, verified, live, liveBadge)

/** `Avatar(url).size(28)`, or an app's own size token (`defineTokens({ avatarSize: { … } })`): a diameter. */
@Composable @androidx.compose.ui.UiComposable
fun Avatar(
  source: String?,
  size: Dp,
  modifier: Modifier = Modifier,
  name: String? = null,
  initials: String? = null,
  shape: AvatarShape = AvatarShape.circle,
  // The rendition an id resolves at (Bloom's `Avatar` `variant`, `thumb` by default).
  variant: String = "thumb",
  // `.tint(.blue)`: the initials disc's tint, over the one its name derives (the DOM's and SwiftUI's `Avatar` too).
  tint: AvatarColor? = null,
  // Bloom's verified mark at the bottom trailing corner (`.verified()`).
  verified: Boolean = false,
  // `.live()`: live-streaming, Bloom's live indicator over the picture (`AvatarLive`); `.liveBadge(false)` keeps the ring alone.
  live: Boolean? = false,
  liveBadge: Boolean = true,
) {
  if (verified) {
    // The DOM's `.bl-avatar-verified`: the verified glyph (14) in the primary on the page's fill, a full disc, 2 past the bottom
    // trailing corner, over the picture; the avatar keeps its own size.
    Box(modifier) {
      Avatar(source, size, Modifier, name, initials, shape, variant, tint, verified = false, live = live, liveBadge = liveBadge)
      Box(
        Modifier.align(Alignment.BottomEnd).offset(x = AVATAR_VERIFIED_OVERHANG, y = AVATAR_VERIFIED_OVERHANG).clip(CircleShape).background(Colors.background),
        contentAlignment = Alignment.Center,
      ) {
        Icon(Icons.verified, AVATAR_VERIFIED_GLYPH, Colors.primary)
      }
    }
    return
  }
  if (live == true) {
    AvatarLive(size, shape, liveBadge, modifier) { AvatarDisc(source, size, Modifier, name, initials, shape, variant, tint) }
  } else {
    AvatarDisc(source, size, modifier, name, initials, shape, variant, tint)
  }
}

/**
 * A live avatar, as the DOM's `.bl-avatar-live` and SwiftUI's `Avatar` draw it (Bloom's `Avatar` `live`): a ring in the error colour
 * inside the disc's edge, 2 wide (1 on a disc of 16 or less), cut to its silhouette; and, past 16 across, the LIVE pill on the disc's
 * foot, centred and hanging 5 below it (drawn over what is under, it takes no room): the word in the error colour's ink at 600, 10
 * (7 on a disc of 32 or less) at any font scale, 1 by 3 inside, rounded 4.
 */
@Composable @androidx.compose.ui.UiComposable
private fun AvatarLive(size: Dp, shape: AvatarShape, badge: Boolean, modifier: Modifier, disc: @Composable () -> Unit) {
  Box(modifier.size(size), contentAlignment = Alignment.BottomCenter) {
    disc()
    Box(Modifier.matchParentSize().border(if (size > 16.dp) 2.dp else 1.dp, Colors.error, shape.shape))
    if (badge && size > 16.dp) {
      val type = with(LocalDensity.current) { (if (size > 32.dp) 10.dp else 7.dp).toSp() }
      Box(Modifier.offset(y = 5.dp).clip(RoundedCornerShape(4.dp)).background(Colors.error).padding(horizontal = 3.dp, vertical = 1.dp)) {
        BasicText(
          so.oxy.bloom.std.BloomWords.live,
          style = wholePx(TextStyle(fontSize = type, lineHeight = 1.2.em, fontWeight = FontWeight(600), color = Colors.onError, fontFamily = BloomFonts.sans())),
          maxLines = 1,
        )
      }
    }
  }
}

/** The disc of an [Avatar]: its picture, else its initials, else Bloom's person glyph. */
@Composable @androidx.compose.ui.UiComposable
private fun AvatarDisc(
  source: String?,
  size: Dp,
  modifier: Modifier,
  name: String?,
  initials: String?,
  shape: AvatarShape,
  variant: String,
  tint: AvatarColor?,
) {
  // An id (an Oxy file id) loads through the app's resolver; with none (or `none`, or an empty
  // URL), it is no picture: the initials disc, or Bloom's person glyph.
  val source = resolveImageSource(source.orEmpty(), variant)
  val clip = shape.shape
  // One rule on every platform (the DOM's and SwiftUI's `Avatar` too): the picture, filled while it loads; with none, the initials
  // disc when it has initials or a name (Bloom's `Avatar` fallback); with neither, Bloom's person glyph in the muted disc.
  if (source.isEmpty()) {
    val text = initials?.trim()?.takeIf { it.isNotEmpty() } ?: name?.takeIf { it.isNotBlank() }?.let(::avatarInitial)
    if (text != null) {
      val tint = avatarTint(tint?.name ?: if (initials.isNullOrBlank() && !name.isNullOrBlank()) avatarTintForName(name) else "neutral")
      // The initial's type follows the disc as drawn: a frame past the size rungs (Profile's 82)
      // takes the large rule (Bloom's `getInitialsTextStyle`), not the rung's.
      // The disc is `size` across (a list of avatars is a list of these): its own size, not a subcomposition to read it back.
      Box(modifier.size(size).clip(clip).background(tint.first), contentAlignment = Alignment.Center) {
        BasicText(text, style = wholePx(avatarInitialsType(size.value).copy(color = tint.second, fontFamily = BloomFonts.sans())))
      }
      return
    }
  }
  val box = modifier.size(size).clip(clip).background(Colors.surface)
  if (source.isEmpty()) {
    // No picture, no name: Bloom's person glyph (`GlyphPerson`), 0.6 of the disc, in the muted ink.
    Box(box, contentAlignment = Alignment.Center) { Icon(Icons.user, size * AVATAR_GLYPH, Colors.muted) }
  } else {
    BloomImage(source, ContentFit.cover, box, benchMark = false, failedState = false)
  }
}

/** `Avatar(…).tint(.blue)`: an initials disc's tint (spec `avatarColor`). */
enum class AvatarColor { neutral, blue, lime, pink }

/** The verified mark's glyph, and how far past the avatar's corner it sits (the DOM's 14px glyph at `right: -2px; bottom: -2px`). */
internal val AVATAR_VERIFIED_GLYPH = 14.dp
internal val AVATAR_VERIFIED_OVERHANG = 2.dp

/** The person glyph's side in an avatar with no picture and no name, as a share of the disc (the DOM's `.bl-avatar-empty`, SwiftUI's `Avatar`). */
internal const val AVATAR_GLYPH = 0.6f

/** The first code point of a name, upper-cased (`getInitial`); `?` for a blank name. */
internal fun avatarInitial(name: String): String {
  val trimmed = name.trim()
  if (trimmed.isEmpty()) return "?"
  val end = trimmed.offsetByCodePoints(0, 1)
  return trimmed.substring(0, end).uppercase()
}

/** The tint a name draws (`avatarTintForName`): JS's 32-bit string hash over UTF-16 units. */
internal fun avatarTintForName(name: String): String {
  var hash = 0
  for (unit in name) hash = hash * 31 + unit.code
  val tints = arrayOf("blue", "lime", "pink", "neutral")
  return tints[Math.abs(hash.toLong()).rem(tints.size).toInt()]
}

/**
 * An initials disc's fill and letter (`resolveAvatarTint`): the host theme's own when it handed
 * them over (`avatarBlue`, `avatarBlueForeground`, …), else the neutral disc.
 */
@Composable @androidx.compose.ui.UiComposable
private fun avatarTint(tint: String): Pair<Color, Color> {
  val colors = LocalThemeColors.current
  val key = "avatar" + tint.replaceFirstChar { it.uppercase() }
  val fill = colors[key]?.let { Color(it) }
  val ink = colors[key + "Foreground"]?.let { Color(it) }
  if (fill != null && ink != null) return fill to ink
  return Colors.surface to Colors.muted
}

/** The initials' type for a diameter (`avatarInitialsType`). */
private fun avatarInitialsType(size: Float): TextStyle = when {
  size <= 20f -> TextStyle(fontSize = 10.sp, lineHeight = 15.sp, fontWeight = FontWeight(600), letterSpacing = 0.sp)
  size <= 24f -> Font.caption1Semibold.copy(letterSpacing = 0.sp)
  size <= 32f -> Font.headlineSemibold
  size <= 40f -> TextStyle(fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight(600), letterSpacing = 0.sp)
  else -> TextStyle(
    fontSize = Math.round(size * 0.45f).sp,
    lineHeight = Math.round(size * 0.6f).sp,
    fontWeight = FontWeight(600),
    letterSpacing = 0.sp,
  )
}

/**
 * `Image(url, alt)`: decoded off the main thread at its drawn size, through [ImagePipeline]. `alt`
 * names it to accessibility (BloomImage reads it as its `accessibilityLabel`); an empty one is
 * decorative. `.onError { message in … }` hears a load that failed.
 */
@Composable @androidx.compose.ui.UiComposable
fun Image(
  source: String,
  alt: String? = null,
  contentFit: ContentFit = ContentFit.cover,
  onError: ((String) -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val named = if (alt.isNullOrEmpty()) modifier else modifier.semantics {
    contentDescription = alt
    role = Role.Image
  }
  // An id (a profile's banner, an Oxy file id) loads through the app's resolver, at full size.
  BloomImage(resolveImageSource(source), contentFit, named, onError = onError)
}

// ---- controls ------------------------------------------------------------------------


/**
 * `Toggle($on)`: Bloom's switch, with the thumb and track animated. `.thumbIcon(.play)` draws a glyph in the knob, in the track's
 * colour. In a `ButtonGroup` it is a segment: 10 in from each side, its track 36 by 20 and its knob 16 (the DOM's `.bl-button-group >
 * .bl-switch`).
 */
@Composable @androidx.compose.ui.UiComposable
fun Toggle(isOn: Binding<Boolean>, label: String = "", tint: Tone = Tone.primary, modifier: Modifier = Modifier, thumbIcon: IconData? = null) {
  val on = isOn.get()
  val grouped = LocalButtonGroup.current
  val track by animateColorAsState(if (on) tint.color else Colors.mutedFill, label = "track")
  val w = if (grouped) 36.dp else 44.dp
  val h = if (grouped) 20.dp else 26.dp
  val knob = h - 4.dp
  val thumb by animateDpAsState(if (on) w - knob - 2.dp else 2.dp, label = "thumb")
  Box(
    modifier
      .then(if (grouped) Modifier.padding(horizontal = 10.dp) else Modifier)
      .size(width = w, height = h)
      .clip(RoundedCornerShape(h / 2))
      .background(track)
      .toggleable(
        value = on,
        interactionSource = remember { MutableInteractionSource() },
        indication = null,
        role = Role.Switch,
        onValueChange = { isOn.set(it) },
      )
      .semantics { contentDescription = label },
  ) {
    Box(Modifier.offset(x = thumb, y = 2.dp).size(knob).clip(CircleShape).background(Colors.white), contentAlignment = Alignment.Center) {
      if (thumbIcon != null) GlyphOf(thumbIcon, if (grouped) 12.dp else 14.dp, track)
    }
  }
}

/** A toolbar owns the rung of its buttons. A group takes one size even through a child view. */
@Composable @androidx.compose.ui.UiComposable
private fun resolvedButtonSize(size: ButtonSize): ButtonSize = when {
  LocalTopToolbarControls.current -> ButtonSize.regular
  LocalButtonGroup.current || LocalSeparatedButtonGroup.current -> inheritedButtonSize
  else -> size
}

val LocalBloomButtonStyle = staticCompositionLocalOf { ButtonStyle.solid }

/** `Button("Save") { … }`: a label's button. */
@Composable @androidx.compose.ui.UiComposable
fun Button(
  label: String,
  onPress: (() -> Unit)? = null,
  size: ButtonSize = inheritedButtonSize,
  style: ButtonStyle = LocalBloomButtonStyle.current,
  tint: Tone = Tone.primary,
  loading: Boolean = false,
  // `.pressed(on)`: a toggle's state (`pressed`, `aria-pressed`); none for a plain button.
  pressed: Boolean? = null,
  // `.selected(on)`: `pressed`'s name in ADR 0015.
  selected: Boolean? = null,
  // `.fullWidth()`: as wide as the stack it is in.
  fullWidth: Boolean = false,
  inverted: Boolean = false,
  // `.linkTone(…)`: a plain button drawn as a link.
  linkTone: LinkTone? = null,
  // `.link(href)`: the button opens `href` (its press replaces the opening).
  link: String? = null,
  modifier: Modifier = Modifier,
  shape: ButtonShape = ButtonShape.pill,
  decoration: (@Composable () -> Unit)? = null,
  colors: Pair<Color, Color>? = null,
  // `.onLongPress { }`: a hold runs it and not the press.
  onLongPress: (() -> Unit)? = null,
  // `.weight(.semibold)`: the label's weight over its size's (a follow toggle's semibold, the old kit's `FollowLabel`).
  weight: FontWeight? = null,
  // `.disabled(on)`: no press, the palette's disabled tint on the glass and the quiet text (no dimming).
  disabled: Boolean = false,
  // `.popOnActivate()`: its content pops as a press turns the toggle on (the like's pop).
  popOnActivate: Boolean = false,
  // `.underline()`: the label's line under it.
  underline: Boolean = false,
  iconSize: IconSize? = null,
) {
  val inToolbar = LocalTopToolbarControls.current || LocalButtonGroup.current
  val (font, rungWeight) = buttonType(if (adaptiveTouch && link == null && linkTone == null) ButtonSize.large else resolvedButtonSize(size))
  Button(
    content = {
      val line = if (underline) androidx.compose.ui.text.style.TextDecoration.Underline else null
      BasicText(
        label, style = wholePx(font.copy(color = currentForeground, fontWeight = weight ?: rungWeight, textDecoration = line)),
        maxLines = if (inToolbar) 1 else Int.MAX_VALUE,
        overflow = if (inToolbar) TextOverflow.Ellipsis else TextOverflow.Clip,
      )
    },
    onPress, size, style, tint, loading = loading, pressed = pressed, selected = selected, fullWidth = fullWidth, inverted = inverted, linkTone = linkTone, link = link, modifier = modifier, shape = shape, decoration = decoration,
    colors = colors, onLongPress = onLongPress, disabled = disabled, popOnActivate = popOnActivate, iconSize = iconSize,
  )
}

/**
 * A button label's type, Bloom's `BUTTON_GEOMETRY` (`src/button/shared.ts`): `caption-1-semibold` at xs, `body-medium` at compact, regular,
 * sm and md, `headline-medium` at large, lg and xl.
 */
private fun buttonType(size: ButtonSize) = when (size) {
  ButtonSize.xs -> Font.caption1 to androidx.compose.ui.text.font.FontWeight.SemiBold
  ButtonSize.compact, ButtonSize.regular, ButtonSize.sm, ButtonSize.md -> Font.body to androidx.compose.ui.text.font.FontWeight.Medium
  ButtonSize.large, ButtonSize.lg, ButtonSize.xl -> Font.headline to androidx.compose.ui.text.font.FontWeight.Medium
}

/**
 * `Button { Icon(.arrowUp); Text("New") }`: a button's views side by side, centred on the line and
 * 2 apart (`BUTTON_GEOMETRY`'s gap, src/button/shared.ts), as React Native's button lays its
 * children.
 */
@Composable @androidx.compose.ui.UiComposable
fun ButtonRow(content: @Composable RowScope.() -> Unit) {
  Row(horizontalArrangement = Arrangement.spacedBy(LocalButtonGap.current), verticalAlignment = Alignment.CenterVertically, content = content)
}

/** A `Button(…).underline()` around its texts: each draws the line under it, as a text's own `.underline()` does ([Text]). */
internal val LocalUnderline = staticCompositionLocalOf { false }

/** [content] with its texts underlined ([LocalUnderline]). */
private fun underlined(content: @Composable () -> Unit): @Composable () -> Unit =
  { CompositionLocalProvider(LocalUnderline provides true) { content() } }

/** The gap between a button's views: 2, and a link button's 4 (`LINK_BUTTON_GAP`). */
internal val LocalButtonGap = staticCompositionLocalOf { 2.dp }

/** `Button(Text("Like")).onPress { … }`: a button whose content is a view; its text takes the button's foreground. */
@Composable @androidx.compose.ui.UiComposable
fun Button(
  content: @Composable () -> Unit,
  onPress: (() -> Unit)? = null,
  size: ButtonSize = inheritedButtonSize,
  style: ButtonStyle = LocalBloomButtonStyle.current,
  tint: Tone = Tone.primary,
  // `.foreground(c)`: the label's colour over the style's.
  foreground: Color? = null,
  // `.loading(busy)`: the content hidden in place (the button keeps its size and rest paint) under
  // the platform's small spinner in the label's colour, and no press (Bloom's `ButtonLoading`).
  loading: Boolean = false,
  // `.pressed(on)`: a toggle's state (`pressed`, `aria-pressed`); none for a plain button. On, it
  // takes the selected paint.
  pressed: Boolean? = null,
  // `.selected(on)`: `pressed`'s name in ADR 0015 (a chip, a tab, a segment, a bell).
  selected: Boolean? = null,
  // `.fullWidth()`: as wide as the stack it is in (the DOM's `.frame(width: .full)`).
  fullWidth: Boolean = false,
  // `.label("Share")`: what assistive technology reads (an icon-only button's name).
  label: String? = null,
  // `.inverted()`: the theme's text colour as the fill and its background as the label, a
  // high-contrast action (Bloom's `inverted`: a signed-out banner's "Create account").
  inverted: Boolean = false,
  // `.linkTone(…)`: a plain button drawn as a link (Bloom's `resolveLinkButtonPalette`): its label
  // in the primary colour, the secondary text or the text colour, on no fill, pressed too; a
  // pressed text link turns to the secondary text. Another style ignores it, as Bloom's does. No
  // underline: Bloom's link underlines on hover alone, which a phone never sends. The emitter
  // drops it beside a `.tint(…)`, which wins on React Native.
  linkTone: LinkTone? = null,
  // `.link(href)`: a tap opens `href` with the platform's opener, and the button is announced as a
  // link; its own press replaces the opening. A plain one is Bloom's link action (as `linkTone`):
  // no container, the label's own line, its views 4 apart (the kit's `isLink`).
  link: String? = null,
  // `Button(Icon(.more))`: the content is one icon. Bloom's square (`isSquare`): as wide as it is
  // high, no side padding (a circle at the pill's radius), the glyph at the icon button's size.
  iconOnly: Boolean = false,
  iconSize: IconSize? = null,
  modifier: Modifier = Modifier,
  shape: ButtonShape = ButtonShape.pill,
  decoration: (@Composable () -> Unit)? = null,
  // `.colors(background, foreground)`: a brand's own fill and label over the palette's, solid, with no edge; on, the fill
  // darkens as a press does (the DOM's `.bl-colors`: 92 % of the fill over black).
  colors: Pair<Color, Color>? = null,
  // `.onLongPress { }`: a hold runs it (with the platform's haptic) and not the press, as on any other view.
  onLongPress: (() -> Unit)? = null,
  // A height of its own in place of its rung's (the FAB's: the bar's height), its corners following it.
  height: Dp? = null,
  // Its side room in place of its rung's, where the row that lays it out says (a post's action: the original EngagementBar's 6).
  padding: Dp? = null,
  // `.weight(.semibold)`: the weight its texts take when they name none (their size's type at that weight).
  weight: FontWeight? = null,
  // `.disabled(on)`: no press and the original's disabled paint: the glass in the palette's disabled tint (one surface step), the label
  // the quiet text, no dimming; a plain one only its quiet text.
  disabled: Boolean = false,
  // `.popOnActivate()`: a toggle's content pops as a press turns it on (the like's pop, `EngagementMotion.pop`): never when `.selected`
  // arrives on (a liked post's first frame, a refetch) nor with the system's animations off; turned off while it plays (an unlike, a like
  // the server refused and the write rolled back), it stops at rest.
  popOnActivate: Boolean = false,
  // `.underline()`: a line under its texts, as the DOM's `text-decoration` on the button reaches every text in it (a "Terms" button).
  underline: Boolean = false,
) {
  @Suppress("NAME_SHADOWING")
  val content: @Composable () -> Unit = if (underline) underlined(content) else content
  // `.selected` is `.pressed`; `.fullWidth()` the stack's width.
  @Suppress("NAME_SHADOWING")
  val pressed = pressed ?: selected
  val pop = remember { androidx.compose.animation.core.Animatable(1f) }
  var pressedOn by remember { mutableStateOf(false) }
  val reduceMotion = Environment.accessibilityReduceMotion
  androidx.compose.runtime.LaunchedEffect(pressed == true) {
    if (popOnActivate && pressed == true && pressedOn && !reduceMotion) {
      pop.snapTo(0f)
      pop.animateTo(1f, EngagementMotion.pop)
    } else if (pop.value < 1f) {
      pop.snapTo(1f)
    }
    pressedOn = false
  }
  @Suppress("NAME_SHADOWING")
  val size = resolvedButtonSize(size)
  val ownsHeight = LocalTopToolbarControls.current || LocalButtonGroup.current || LocalSeparatedButtonGroup.current
  val requested = if (fullWidth) modifier.fillMaxWidth() else modifier
  @Suppress("NAME_SHADOWING")
  val joined = LocalFloatingBottomToolbarInput.current && style == ButtonStyle.plain && !LocalButtonGroup.current
  val modifier = if (ownsHeight) Modifier.height(toolbarControl(joined)).then(requested) else requested
  // A label-only button lets the menu own the hit target and its accessibility action; on a TV it is the menu's control itself, the
  // focus stop that opens it (`Menu`).
  val trigger = LocalTriggerPress.current
  val uri = androidx.compose.ui.platform.LocalUriHandler.current
  val press: (() -> Unit)? = if (onPress == null && link == null && trigger != null && !LocalTv.current) null else {
    {
      if (popOnActivate) pressedOn = pressed != true
      if (onPress != null) onPress() else if (link != null) runCatching { uri.openUri(link) }
      trigger?.invoke()
    }
  }
  val labelled = if (label == null) modifier else modifier.semantics { contentDescription = label }
  val named = if (link == null) labelled else labelled.bloomRole(AccessibilityRole.link)
  // In a button group: Bloom's floating control, its segment of the group's island. In a floating top toolbar a quiet Button is one
  // of its neutral glass islands; a prominent one (solid, glassProminent, `.colors`, `.inverted()`) keeps its tint, as on the web.
  val prominent = ((style == ButtonStyle.solid || style == ButtonStyle.glassProminent) && tint != Tone.neutral) || colors != null || inverted
  if (LocalButtonGroup.current || (LocalTopToolbarControls.current && !prominent)) {
    ChromeButton(
      content, press, named, pressed = pressed, decoration = decoration, joined = joined, iconOnly = iconOnly,
      iconSize = iconSize, disabled = disabled, loading = loading, onLongPress = onLongPress,
    )
    return
  }
  val isLink = style == ButtonStyle.plain && (link != null || linkTone != null)
  val linkInk = if (style == ButtonStyle.plain) linkTone else null
  // The neutral tone is the text colour on the neutral glass (plain: the secondary text); a tone's prominent styles (`solid`,
  // `glassProminent`) its fill under its own ink, its quiet ones (`subtle`, `glass`, `outline`) its text colour, as the web's palettes.
  val neutral = tint == Tone.neutral
  val (rest, restFg) = when {
    colors != null -> colors
    inverted -> Colors.foreground to Colors.background
    linkInk == LinkTone.primary -> Colors.transparent to Colors.primary
    linkInk == LinkTone.secondary -> Colors.transparent to Colors.muted
    linkInk == LinkTone.text -> Colors.transparent to Colors.foreground
    neutral && style == ButtonStyle.plain -> Colors.transparent to Colors.muted
    neutral -> Colors.card to Colors.foreground
    else -> when (style) {
      ButtonStyle.solid, ButtonStyle.glassProminent -> tint.color to tint.on()
      ButtonStyle.subtle, ButtonStyle.glass, ButtonStyle.outline -> toneSubtle(tint) to tint.text()
      ButtonStyle.plain -> Colors.transparent to tint.color
    }
  }
  val on = pressed == true
  val bg = when {
    // An inverted button keeps its foreground / background pair when selected.
    // A neutral pressed fill here leaves the dark glyph over a dark surface.
    colors != null || inverted -> if (on) androidx.compose.ui.graphics.lerp(rest, Color.Black, 0.08f) else rest
    on && linkInk == null -> pressedFill(style, tint, rest)
    else -> rest
  }
  // A neutral plain button's label leaves the secondary text once it is on (`paint(2)`); a text
  // link's turns to it.
  val fg = when {
    inverted || colors != null -> restFg
    on && linkInk == LinkTone.text -> Colors.muted
    on && linkInk == null && neutral && style == ButtonStyle.plain -> Colors.foreground
    else -> restFg
  }
  // Bloom's Button scale (ADR 0015): compact 28, regular 44 and large 52 on a touch screen (the web's under touch), then the older rungs
  // 24, 32, 36, 44, 56; each side's padding plus the label's own (BUTTON_GEOMETRY). The press is Compose's `clickable`, which widens a
  // target under 48 dp to 48 without moving the layout: Android's touch area, the rule's `hitSlop`.
  val (rung, sidePad) = buttonRung(size)
  val touch = adaptiveTouch
  val h = if (ownsHeight) chromeControl else height ?: if (touch) maxOf(rung, ChromeMetrics.touchTarget) else rung
  // One base (ADR 0015's one Button, the owner's rule of 2026-12-13): every style but plain is the toolbar's glass, its light rim the
  // hairline; the style and tint choose only the glass's tint and the label's ink (the web's `.bl-button.bl-glass`, iOS's `bloomButtonBase`).
  // The radius follows the box the button is given (a capsule: half the smaller side), not the rung's height: a `.frame(width: 56, height:
  // 56)` on a 44 dp circle is a circle still. A squircle is Bloom's superellipse when the button is square, a rounded box of 30 % otherwise,
  // as is `rounded`; glass, which rounds a box, takes 30 % of the height for both.
  val square = iconOnly || shape == ButtonShape.circle
  val outline = when {
    shape == ButtonShape.squircle && square -> BloomShapes.of("squircle")
    shape == ButtonShape.squircle || shape == ButtonShape.rounded -> RoundedCornerShape(kotlin.math.round(ROUNDED_PERCENT).toInt())
    else -> RoundedCornerShape(50)
  }
  val corner = if (shape == ButtonShape.squircle || shape == ButtonShape.rounded) h * (ROUNDED_PERCENT / 100f) else Dp.Infinity
  // A link: the label's own line box and no side padding (the kit's `isLink`); it has no fill to round.
  val bare = isLink && !square
  val padX = if (bare) 0.dp else padding ?: sidePad
  val geometry = when {
    square -> Modifier.size(h)
    bare -> Modifier
    shape == ButtonShape.fit -> Modifier.height(h).widthIn(min = h)
    touch && height == null -> Modifier.heightIn(min = h).widthIn(min = ChromeMetrics.touchTarget)
    else -> Modifier.height(h)
  }
  // The glass's tint: none for the neutral glass (`glass`, `outline`, the neutral tone), the tone's fill for `solid` and `glassProminent`, its
  // soft fill (the subtle wash over the card, opaque, as the web's `resolveSurfaceFill`) for `subtle`; `.inverted()` and `.colors` tint it
  // with their fill; chosen (`.selected`), the palette's pressed fill.
  val base = style != ButtonStyle.plain
  val glassTint: Color? = when {
    !base -> null
    disabled -> Colors.popover
    on && linkInk == null -> bg
    colors != null || inverted -> rest
    neutral -> null
    style == ButtonStyle.solid || style == ButtonStyle.glassProminent -> tint.color
    style == ButtonStyle.subtle -> toneSubtle(tint).compositeOver(Colors.card)
    else -> null
  }
  val material = when {
    // A plain button has no base: on, its fill is the tone's wash alone.
    !base -> if (on) Modifier.background(bg, outline) else Modifier
    else -> {
      val glass = glassTint?.let { GlassValue.regular.tint(it) } ?: GlassValue.regular
      // Keep the solid tone under its contrasting label, including over a light sheet.
      val solid = touch && style == ButtonStyle.solid && !neutral && !disabled && colors == null && !inverted
      Modifier.bloomGlass(glass.copy(opaqueTint = solid).interactive(), corner)
    }
  }
  // The D-pad's focus on it (a key's, not a touch's): the fill inverts, the theme's text colour under its background as the label
  // (`docs/tv.mdx` §2), in its own shape; no ring, no shadow.
  val keys = androidx.compose.ui.platform.LocalInputModeManager.current.inputMode == androidx.compose.ui.input.InputMode.Keyboard
  val focusedState = remember { androidx.compose.runtime.mutableStateOf(false) }
  val keyFocus = keys && focusedState.value
  // A Button drawn in a screen joins it: a screen waiting for a focusable view takes the focus (`screenFocus`).
  val screen = LocalScreenFocus.current
  androidx.compose.runtime.DisposableEffect(screen) {
    screen?.join()
    onDispose {}
  }
  // The screen gives the focus back to it as it comes back in front, if it had it last (`ScreenFocusState.last`).
  val again = remember { androidx.compose.ui.focus.FocusRequester() }
  Box(
    // No Material ripple: the press is the material's (the engine's jelly on glass).
    named.then(geometry).then(material)
      .then(if (keyFocus) Modifier.background(Colors.foreground, outline) else Modifier)
      .then(Modifier.focusRequester(again))
      .then(Modifier.onFocusChanged {
        focusedState.value = it.isFocused
        if (it.isFocused) screen?.last = { runCatching { again.requestFocus() }.getOrDefault(false) }
      })
      .then(
        Modifier.bloomNodePress(press, onLongPress, enabled = !loading && !disabled),
      )
      .then(if (disabled) Modifier.semantics { this.disabled() } else Modifier)
      .semantics { if (loading) stateDescription = "busy" }
      .then(if (pressed != null) Modifier.semantics { toggleableState = androidx.compose.ui.state.ToggleableState(on) } else Modifier),
    contentAlignment = Alignment.Center,
  ) {
    if (decoration != null) ButtonDecoration(Modifier.matchParentSize(), decoration)
    val color = if (keyFocus) Colors.background else if (disabled) Colors.textTertiary else foreground ?: fg
    // The label's box clips nothing, as the DOM's `.bl-button-label`: what hangs past it (a tab's badge from its glyph's corner) is drawn in the
    // button's own room. (It clipped to the button's outline at the label's own height, a pill 36 high in a 62 tab, and cut off the badge.)
    Box(Modifier.padding(horizontal = if (square) 0.dp else padX), contentAlignment = Alignment.Center) {
      Box(
        (if (loading) Modifier.alpha(0f) else Modifier).then(if (popOnActivate) Modifier.togglePop({ pop.value }, color) else Modifier),
        contentAlignment = Alignment.Center,
      ) {
        CompositionLocalProvider(LocalToolbarActions provides false, LocalForeground provides color) {
          if (iconOnly) {
            CompositionLocalProvider(LocalIconSize provides (iconSize?.dp ?: iconButtonGlyph(size))) { content() }
          } else if (bare) {
            CompositionLocalProvider(LocalButtonGap provides 4.dp) { content() }
          } else if (weight != null || touch) {
            val (font, defaultWeight) = buttonType(if (touch) ButtonSize.large else size)
            CompositionLocalProvider(LocalLabelType provides (font to (weight ?: defaultWeight))) { content() }
          } else {
            content()
          }
        }
      }
      // The spinner at the size's glyph (14, 18, 20, 20, 24; an icon-only button's own table), as the DOM's `.bl-loading`.
      if (loading) BloomSpinner(if (iconOnly) iconButtonGlyph(size) else buttonSpinnerSide(size), color)
    }
  }
}

/**
 * A decorative slot shares the control's size and glass deformation. Clip its input hierarchy
 * to that size, but replay its drawing outside the clip so the light can cross an adjacent
 * control without stealing its touches. The outer material moves the recorded layer with the
 * label. Content invalidations update the recording; this does not capture a bitmap.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun ButtonDecoration(modifier: Modifier, content: @Composable () -> Unit) {
  val paint = androidx.compose.ui.graphics.rememberGraphicsLayer()
  Box(modifier.clearAndSetSemantics {}.drawWithContent {
    drawContent()
    drawLayer(paint)
  }.clipToBounds().drawWithContent {
    paint.record { this@drawWithContent.drawContent() }
  }, contentAlignment = Alignment.Center) {
    content()
    // This passive front sibling leaves in-bounds presses to the actual button.
    Box(Modifier.matchParentSize().pointerInput(Unit) { kotlinx.coroutines.awaitCancellation() })
  }
}

/** An icon button's glyph, Bloom's `ICON_BUTTON_ICON_SIZE`: 16 compact, 20 regular, 24 large (14, 16, 20, 20 and 24 on the older rungs). */
@Composable @androidx.compose.ui.UiComposable
internal fun iconButtonGlyph(size: ButtonSize) = if (adaptiveTouch) when (size) {
  ButtonSize.xs, ButtonSize.compact, ButtonSize.sm, ButtonSize.md -> 22.dp
  else -> 24.dp
} else when (size) {
  ButtonSize.xs -> 14.dp
  ButtonSize.compact, ButtonSize.sm -> 16.dp
  ButtonSize.regular, ButtonSize.md, ButtonSize.lg -> 20.dp
  ButtonSize.large, ButtonSize.xl -> 24.dp
}

/**
 * A Button's height and side room at each size, on a touch screen (ADR 0015): compact 28, regular 44, large 52, then the older rungs.
 * The one table every Button reads, a text Button and an icon Button alike, and a group's island and a toolbar's button too
 * ([chromeControl]): two controls of one size are one height.
 */
internal fun buttonRung(size: ButtonSize): Pair<Dp, Dp> = when (size) {
  ButtonSize.xs -> 24.dp to 10.dp
  ButtonSize.compact -> 28.dp to 10.dp
  ButtonSize.sm -> 32.dp to 10.dp
  ButtonSize.md -> 36.dp to 12.dp
  ButtonSize.regular, ButtonSize.lg -> 44.dp to 12.dp
  ButtonSize.large -> 52.dp to 16.dp
  ButtonSize.xl -> 56.dp to 20.dp
}

/** A rounded Button's corner, a share of its height: 17 of 62 (Mention's compose button), the web's `--bl-btn-rounded`. */
private const val ROUNDED_PERCENT = 27.4f

/**
 * A pressed button's fill: Bloom's `selected` paint, the palette's `active` state
 * (`resolveCanonicalButtonPalette`'s `paint(2)`). Neutral: the tertiary background (popover) on a
 * surface, the muted wash when plain. A tone: its subtle wash when plain or outlined, else its fill
 * 8% toward black. On the glass base it is the glass's tint.
 */
@Composable @androidx.compose.ui.UiComposable
private fun pressedFill(style: ButtonStyle, tint: Tone, rest: Color): Color {
  if (tint == Tone.neutral) return if (style == ButtonStyle.plain) Colors.mutedFill else Colors.popover
  return when (style) {
    ButtonStyle.plain -> toneSubtle(tint)
    // The glass's tint is opaque (its veil sets the alpha): the subtle wash over the card, as the web's `resolveSurfaceFill`.
    ButtonStyle.subtle, ButtonStyle.glass, ButtonStyle.outline -> androidx.compose.ui.graphics.lerp(toneSubtle(tint).compositeOver(Colors.card), Colors.black, 0.08f)
    else -> androidx.compose.ui.graphics.lerp(rest, Colors.black, 0.08f)
  }
}

/** A tone's subtle wash (`resolveAccentColors(…, 'subtle')`'s tint). */
@Composable @androidx.compose.ui.UiComposable
private fun toneSubtle(tint: Tone): Color {
  val p = BloomTheme.palette
  return when (tint) {
    Tone.neutral -> Colors.mutedFill
    Tone.accent, Tone.vivid, Tone.primary -> p.primarySubtle
    Tone.support, Tone.secondary -> p.secondarySubtle
    Tone.action, Tone.tertiary -> p.tertiarySubtle
    Tone.success -> p.successSubtle
    Tone.warning -> p.warningSubtle
    Tone.danger, Tone.error -> p.errorSubtle
    Tone.info -> p.infoSubtle
  }
}

// ---- grouped settings ----------------------------------------------------------------

/** `GroupedSection.style` (spec `groupedSectionStyle`): the card's fill. */
enum class GroupedSectionStyle { plain, filled }

/** `GroupedSection.separator` (spec `groupedSeparator`): what sets a section's rows apart. */
enum class GroupedSeparator { space, line, none }

/**
 * `GroupedSection { … }.title(t)`: Bloom's grouped settings card at its comfortable density
 * (`src/grouped-section/GroupedSection.tsx`), 16 above whatever follows it.
 *
 * - `.title`: `caption-2-semibold` in capitals, tracked 0.6, the secondary text, 20 from the sides,
 *   4 above and 6 below;
 * - the card: radius 28, clipped, painted as a card of the material. Its fill is the surface layer's
 *   (`useSurfaceLayer`): the card colour on the page, the next surface up inside another surface;
 *   `.style(.plain)` the card colour, `.style(.filled)` the secondary background (`surface`);
 * - `.separator`: `space` (the default) sets rows 2 apart in the colour behind the card, `line` a
 *   hairline of the border at 30%, 16 in from the start, `none` nothing;
 * - `.caption`: `caption-1-regular` in the tertiary text under the card, 20 from the sides, 6 below.
 */
@Composable @androidx.compose.ui.UiComposable
fun GroupedSection(
  title: String? = null,
  caption: String? = null,
  style: GroupedSectionStyle? = null,
  separator: GroupedSeparator = GroupedSeparator.space,
  modifier: Modifier = Modifier,
  // `.footerAction("See all") { … }`: the card's last row, the one Button, plain, centred across the row (the DOM's `.bl-section-footer-action`).
  footerLabel: String? = null,
  onFooterAction: (() -> Unit)? = null,
  content: @Composable () -> Unit,
) {
  val parent = Colors.surfaceFill
  val fill = when (style) {
    GroupedSectionStyle.filled -> Colors.surface
    GroupedSectionStyle.plain -> Colors.card
    null -> Colors.raisedFill
  }
  val shape = RoundedCornerShape(28.dp)
  val section = modifier.fillMaxWidth()
  Column(if (LocalStackHasGap.current) section else section.padding(bottom = 16.dp)) {
    if (!title.isNullOrEmpty()) {
      BasicText(
        title.uppercase(),
        Modifier.padding(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 6.dp),
        style = wholePx(
          textStyleOf(Font.caption2Semibold.copy(letterSpacing = 0.6.sp), androidx.compose.ui.unit.TextUnit.Unspecified)
            .copy(color = Colors.muted, fontFamily = BloomFonts.sans()),
        ),
      )
    }
    val line = mixColors(fill, Colors.foreground, if (LocalDark.current) 0.2f else 0.14f)
    val rows = GroupedRowsStyle(separator, parent, line)
    androidx.compose.runtime.CompositionLocalProvider(LocalGroupedRows provides rows) {
      GroupedRows(rows, Modifier.fillMaxWidth().bloomMaterial(shape, fill).clip(shape)) {
        SurfaceContent(fill, content)
        if (footerLabel != null && onFooterAction != null) {
          Button(
            footerLabel,
            onPress = onFooterAction,
            style = ButtonStyle.plain,
            tint = Tone.neutral,
            shape = ButtonShape.fit,
            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
          )
        }
      }
    }
    if (!caption.isNullOrEmpty()) {
      BasicText(
        caption,
        Modifier.padding(start = 20.dp, end = 20.dp, top = 6.dp),
        style = wholePx(
          textStyleOf(Font.caption1Regular, androidx.compose.ui.unit.TextUnit.Unspecified)
            .copy(color = Colors.textTertiary, fontFamily = BloomFonts.sans()),
        ),
      )
    }
  }
}

/** How a grouped section sets its rows apart: its separator, the colour behind the card (`space`) and the hairline's (`line`). */
internal data class GroupedRowsStyle(val separator: GroupedSeparator, val parent: Color, val line: Color)

/** The rows' style of the `GroupedSection` around (a `GroupedSectionCollapse` lays its rows out as the section's); none outside one. */
internal val LocalGroupedRows = androidx.compose.runtime.staticCompositionLocalOf<GroupedRowsStyle?> { null }

/**
 * A grouped section's rows, one under another, set apart by its separator: `space` the colour behind the card, 2 tall; `line` a hairline of
 * the border at 30%, 16 in from the start; `none` nothing. A row that takes no room (a shut `GroupedSectionCollapse`) is no row: no separator
 * before it, and the next row is set apart from the one before it.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun GroupedRows(style: GroupedRowsStyle, modifier: Modifier, content: @Composable () -> Unit) {
  val gapYs = remember { IntArrayHolder() }
  Layout(
    content = content,
    modifier = modifier.drawBehind {
      for (y in gapYs.values.take(gapYs.count)) {
        when (style.separator) {
          GroupedSeparator.space -> drawRect(style.parent, Offset(0f, y.toFloat()), androidx.compose.ui.geometry.Size(size.width, 2.dp.toPx()))
          GroupedSeparator.line -> drawRect(style.line, Offset(16.dp.toPx(), y.toFloat()), androidx.compose.ui.geometry.Size(size.width - 16.dp.toPx(), 1.dp.toPx()))
          GroupedSeparator.none -> {}
        }
      }
    },
  ) { measurables, constraints ->
    val placeables = measurables.map { it.measure(constraints.copy(minHeight = 0)) }
    val gap = when (style.separator) {
      GroupedSeparator.space -> 2.dp.roundToPx()
      GroupedSeparator.line -> 1.dp.roundToPx()
      GroupedSeparator.none -> 0
    }
    val shown = placeables.count { it.height > 0 }
    gapYs.ensure(maxOf(shown - 1, 0))
    val height = placeables.sumOf { it.height } + gap * maxOf(shown - 1, 0)
    layout(constraints.fillWidth(placeables.maxOfOrNull { it.width } ?: 0), height) {
      var y = 0
      var gaps = 0
      placeables.forEach { p ->
        if (p.height > 0 && gaps < gapYs.count && y > 0) {
          gapYs.values[gaps++] = y
          y += gap
        }
        p.place(0, y)
        y += p.height
      }
    }
  }
}

/**
 * `GroupedSectionCollapse(open) { rows }`: rows of the `GroupedSection` around shown while [open], revealed and hidden in place over the
 * kit's row reveal (`REVEAL_TRANSITION`: 320 ms on `cubic-bezier(0.22, 1, 0.36, 1)`), as the DOM's `collapsible.ts` draws it. Its rows are
 * the section's: the section sets the collapse apart from the row above it while it shows, and it sets its own rows apart from each other
 * with the section's separator. Shut, it takes no room and no separator.
 */
@Composable @androidx.compose.ui.UiComposable
fun GroupedSectionCollapse(open: Boolean, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val rows = LocalGroupedRows.current
  Collapsible(open, modifier = modifier, durationMs = GROUPED_COLLAPSE_MS, easing = GroupedCollapseEasing) {
    if (rows == null) content() else GroupedRows(rows, Modifier.fillMaxWidth(), content)
  }
}

/** The kit's row reveal: 320 ms on its ease-out. */
private const val GROUPED_COLLAPSE_MS = 320
private val GroupedCollapseEasing = androidx.compose.animation.core.CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

internal class IntArrayHolder {
  var values = IntArray(8)
  var count = 0
  fun ensure(n: Int) {
    if (values.size < n) values = IntArray(n)
    count = n
  }
}

/**
 * A row of a grouped section, Bloom's `GroupedSectionItem` at its comfortable density: 16 from the
 * sides, 12 above and below, at least 52 tall, its parts 12 apart and centred.
 *
 * - `.leadingView(v)`: the row's glyph, in a box at least 28 square;
 * - the title: 15 on a 20 line, medium, the text colour (`.destructive()`: the error colour), on
 *   `.lines` lines (1; 0 for any); `.description` under it, 2 apart, `body-2-regular` in the
 *   secondary text on `.descriptionLines` lines (2);
 * - `.value(v)`: the row's value after the text, `body-2-regular` in the secondary text, one line;
 * - `.trailing(v)`: the row's control; `.wrapControl()`: the control wraps under the text, 8 below,
 *   when the text would be narrower than 140;
 * - a chevron (`arrowRightS`, 16, the tertiary text) at the end when the row has a press, unless
 *   `.chevron(false)`; `.chevron()` draws one without a press;
 * - `.onPress`: the whole row, at 60% while pressed.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable @androidx.compose.ui.UiComposable
fun GroupedSectionItem(
  title: String,
  description: String? = null,
  value: String? = null,
  wrapControl: Boolean = false,
  leadingView: (@Composable () -> Unit)? = null,
  trailing: (@Composable () -> Unit)? = null,
  chevron: Boolean? = null,
  lines: Long = 1L,
  descriptionLines: Long = 2L,
  destructive: Boolean = false,
  onPress: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
  disabled: Boolean = false,
  // `.onLongPress { … }`: a hold on the row, one gesture with its press (a hold runs it and not the tap).
  onLongPress: (() -> Unit)? = null,
) {
  val source = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  // A disabled row fades only when it takes a press (the kit's `Pressable` branch, `DISABLED_OPACITY`); one that does nothing keeps its ink.
  val press = if (onPress != null || onLongPress != null) {
    Modifier
      .graphicsLayer { alpha = if (disabled) 0.5f else if (pressed) 0.6f else 1f }
      .bloomNodePress(onPress, onLongPress, enabled = !disabled, interactionSource = source, role = androidx.compose.ui.semantics.Role.Button)
  } else Modifier
  val titleStyle = textStyleOf(Font.bodyMedium.copy(fontSize = 15.sp), androidx.compose.ui.unit.TextUnit.Unspecified)
    .copy(color = if (destructive) Colors.error else Colors.foreground, fontFamily = BloomFonts.sans())
  val quiet = textStyleOf(Font.body2Regular, androidx.compose.ui.unit.TextUnit.Unspecified)
    .copy(color = Colors.muted, fontFamily = BloomFonts.sans())
  val text: @Composable (Modifier) -> Unit = { m ->
    Column(m, verticalArrangement = Arrangement.spacedBy(2.dp)) {
      BasicText(title, style = wholePx(titleStyle), maxLines = if (lines <= 0L) Int.MAX_VALUE else lines.toInt(), overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
      if (!description.isNullOrEmpty()) {
        BasicText(
          description,
          style = wholePx(quiet),
          maxLines = if (descriptionLines <= 0L) Int.MAX_VALUE else descriptionLines.toInt(),
          overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
        )
      }
    }
  }
  val hasChevron = chevron ?: (onPress != null)
  val tail: @Composable () -> Unit = {
    if (!value.isNullOrEmpty()) BasicText(value, style = wholePx(quiet), maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
    if (trailing != null) trailing()
    if (hasChevron) Icon(Icons.arrowRightS, IconSize.sm, Colors.textTertiary)
  }
  val lead: @Composable () -> Unit = {
    if (leadingView != null) {
      Box(Modifier.sizeIn(minWidth = 28.dp, minHeight = 28.dp), contentAlignment = Alignment.Center) { leadingView() }
    }
  }
  val box = modifier.fillMaxWidth().then(press).sizeIn(minHeight = 52.dp).padding(horizontal = 16.dp, vertical = 12.dp)
  val hasControl = !value.isNullOrEmpty() || trailing != null || hasChevron
  Layout(modifier = box, content = {
    text(Modifier)
    lead()
    if (hasControl) Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) { tail() }
  }) { children, constraints ->
    val loose = constraints.copy(minWidth = 0, minHeight = 0)
    val gap = 12.dp.roundToPx()
    val leading = if (leadingView != null) children[1].measure(loose) else null
    val inset = if (leading == null) 0 else leading.width + gap
    val control = if (hasControl) children.last().measure(loose) else null
    val end = if (control == null) 0 else control.width + gap
    val wraps = wrapControl && control != null && constraints.hasBoundedWidth &&
      constraints.maxWidth - inset - end < 140.dp.roundToPx()
    val textWidth = if (constraints.hasBoundedWidth)
      (constraints.maxWidth - inset - if (wraps) 0 else end).coerceAtLeast(0) else constraints.maxWidth
    val text = children.first().measure(loose.copy(
      minWidth = if (constraints.hasBoundedWidth) textWidth else 0, maxWidth = textWidth,
    ))
    val width = if (constraints.hasBoundedWidth) constraints.maxWidth else maxOf(constraints.minWidth, inset + text.width + end)
    val labelHeight = maxOf(leading?.height ?: 0, text.height)
    val rowGap = if (wraps) Space.sm.roundToPx() else 0
    val contentHeight = if (wraps) labelHeight + rowGap + control!!.height else maxOf(labelHeight, control?.height ?: 0)
    val height = contentHeight.coerceIn(constraints.minHeight, constraints.maxHeight)
    layout(width, height) {
      val firstHeight = if (wraps) labelHeight else height
      if (leading != null) leading.placeRelative(0, (firstHeight - leading.height) / 2)
      text.placeRelative(inset, (firstHeight - text.height) / 2)
      if (control != null) {
        if (wraps) control.placeRelative(0, labelHeight + rowGap)
        else control.placeRelative(width - control.width, (height - control.height) / 2)
      }
    }
  }
}

// ---- the post's action bar -----------------------------------------------------------
// A post's actions (ADR 0015): each is Bloom's Button, plain and compact, its ink the neutral tint at rest and its tone's when on
// (`selected`); the bar lays them out at the original EngagementBar's row (each action its glyph and 2 above and below, 6 of room
// each side, 4 between glyph and count), bled by those 6 so the first glyph lines up with the content,
// and sizes their glyph (Bloom's EngagementBar rungs: 20 at `md`) and their 13 tabular count; the pop when a press turns one on, and
// the count's roll.

private const val ENGAGEMENT_BLEED = 6
private const val ENGAGEMENT_TOUCH_PADDING = 2
private const val ENGAGEMENT_COUNT_GAP = 4
/** The original EngagementBar's vertical action: a 44 target, and its count's line (13 in the face's own line, 16). */
private const val ENGAGEMENT_TARGET = 44
private const val ENGAGEMENT_COUNT_LINE = 16
private const val ROLL_DISTANCE = 10

private val LocalCountFormat = staticCompositionLocalOf<(Long) -> String> { { it.toString() } }

/** `ActionBar.tint`: the page's colours, or white over a picture or a video (`onImage`). */
enum class EngagementBarTone { default, onImage }

/**
 * What the bar tells its actions (Bloom's `resolveEngagementPaint`): the glyph's size per
 * `size` (`GEOMETRY`: xs 16, sm 18, md 20, lg 28), the count's, the bar's axis (a vertical bar's
 * action is a column, at least 44 square, 4 above and below), the tone (on an image the glyph and
 * count at rest are white, held on a 16% white wash), and whether a zero count shows.
 */
private class EngagementLook(
  val icon: IconSize,
  val countSize: androidx.compose.ui.unit.TextUnit,
  val vertical: Boolean,
  val onImage: Boolean,
  val showZero: Boolean,
)

private val LocalEngagementLook = staticCompositionLocalOf {
  EngagementLook(IconSize.md, Font.sm.fontSize, vertical = false, onImage = false, showZero = false)
}

private fun engagementLook(size: ControlSize, axis: Axis, tint: EngagementBarTone, showZero: Boolean) =
  EngagementLook(
    icon = when (size) {
      ControlSize.xs -> IconSize.sm
      ControlSize.sm -> IconSize._18
      ControlSize.md -> IconSize.md
      ControlSize.lg, ControlSize.xl -> IconSize.xl
    },
    countSize = when (size) {
      ControlSize.xs -> Font.xs.fontSize
      ControlSize.sm -> 12.sp
      else -> Font.sm.fontSize
    },
    vertical = axis == Axis.vertical,
    onImage = tint == EngagementBarTone.onImage,
    showZero = showZero,
  )

/** A vertical bar's actions are the same `RowScope` content, stacked: a row's weights do nothing there. */
private object StackedRowScope : RowScope {
  override fun Modifier.weight(weight: Float, fill: Boolean): Modifier = this
  override fun Modifier.align(alignment: Alignment.Vertical): Modifier = this
  override fun Modifier.alignBy(alignmentLine: androidx.compose.ui.layout.HorizontalAlignmentLine): Modifier = this
  override fun Modifier.alignByBaseline(): Modifier = this
  override fun Modifier.alignBy(alignmentLineBlock: (androidx.compose.ui.layout.Measured) -> Int): Modifier = this
}

/** `ActionBar { … }.trailing { … }.countFormat(f)`: the actions, the trailing ones at the far edge. */
@Composable @androidx.compose.ui.UiComposable
fun ActionBar(
  trailing: (@Composable RowScope.() -> Unit)? = null,
  countFormat: ((Long) -> String)? = null,
  size: ControlSize = ControlSize.md,
  axis: Axis = Axis.horizontal,
  tint: EngagementBarTone = EngagementBarTone.default,
  showZeroCounts: Boolean = false,
  modifier: Modifier = Modifier,
  content: @Composable RowScope.() -> Unit,
) {
  val format = countFormat ?: LocalCountFormat.current
  val look = engagementLook(size, axis, tint, showZeroCounts)
  CompositionLocalProvider(LocalCountFormat provides format, LocalEngagementLook provides look) {
    // Vertical (a video's column): the actions stacked 8 apart, centred, the trailing ones last.
    if (look.vertical) {
      Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        with(StackedRowScope) {
          content()
          trailing?.invoke(this)
        }
      }
      return@CompositionLocalProvider
    }
    // In a button group (a video page's like) the bar is a segment of the island, as the DOM's `.bl-button-group > .bl-actionbar`: its
    // content's width and no bleed past the island, its actions the group's segments. Bled there, in a row that scrolls (no width to
    // fill), the island was 12 narrower than its action: a pill narrower than tall.
    val bar = if (LocalButtonGroup.current) modifier else modifier.fillMaxWidth().bleed(ENGAGEMENT_BLEED.dp)
    // Reserve the trailing buttons' natural width first. Extra actions or large counts
    // can flow onto another line without shrinking Save or taking the feed's swipe.
    if (adaptiveTouch && trailing != null && !LocalButtonGroup.current) {
      Row(bar) {
        HStack(wrap = true, modifier = Modifier.weight(1f), content = content)
        trailing()
      }
      return@CompositionLocalProvider
    }
    Row(bar, verticalAlignment = Alignment.CenterVertically) {
      content()
      if (trailing != null) {
        Row(Modifier.weight(1f), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
          trailing()
        }
      }
    }
  }
}

/** Wider than its parent by `x` on both sides (a negative margin). */
private fun Modifier.bleed(x: androidx.compose.ui.unit.Dp): Modifier = layout { measurable, constraints ->
  val px = x.roundToPx()
  val wide = if (constraints.hasBoundedWidth) {
    constraints.copy(minWidth = constraints.minWidth + 2 * px, maxWidth = constraints.maxWidth + 2 * px)
  } else constraints
  val placeable = measurable.measure(wide)
  layout((placeable.width - 2 * px).coerceAtLeast(0), placeable.height) { placeable.place(-px, 0) }
}

/** Bloom's `inOutQuad`: the pop's dip, before its swell rides `EngagementMotion.pop`'s curve. */
private val InOutQuad = androidx.compose.animation.core.CubicBezierEasing(0.455f, 0.03f, 0.515f, 0.955f)

/** The pop's glyph scale at `t` (0…1): it dips to `EngagementMotion.dip` (0.7) by 1/10, swells to `swell` (1.2) by 4/10, settles. */
private fun popScale(t: Float): Float {
  val dip = EngagementMotion.dip
  val swell = EngagementMotion.swell
  return when {
    t < 0.1f -> 1f - (1f - dip) * InOutQuad.transform(t / 0.1f)
    t < 0.4f -> dip + (swell - dip) * ((t - 0.1f) / 0.3f)
    else -> swell - (swell - 1f) * ((t - 0.4f) / 0.6f)
  }
}

/**
 * The pop a press that turns a toggle on plays (`Button(…).popOnActivate()`), at `t()` (1 at rest, read as it is drawn): the content dips,
 * swells and settles ([popScale]) while a 2 dp ring of `ring` bursts from 0.4 to 1.6 of it and fades from 0.6, as the web's `bl-pop`.
 */
internal fun Modifier.togglePop(t: () -> Float, ring: Color): Modifier =
  drawBehind {
    val v = t()
    if (v < 1f) {
      drawCircle(ring, radius = size.minDimension / 2 * (0.4f + 1.2f * v), alpha = 0.6f * (1f - v), style = Stroke(width = 2.dp.toPx()))
    }
  }.graphicsLayer {
    val v = t()
    val scale = if (v < 1f) popScale(v) else 1f
    scaleX = scale
    scaleY = scale
  }

/**
 * One engagement action (Bloom's `EngagementAction`): a glyph, its count, its active state and tone.
 * [popOnActivate] pops the glyph when a press turns the action on; [rollCount] rolls the count from the
 * value it had at the press to the one the press brought. Neither plays for a change no press made.
 * [loading] draws Bloom's spinner (16, in the resting colour) in the glyph's place and takes no press.
 */
@Composable @androidx.compose.ui.UiComposable
fun Action(
  icon: IconData,
  label: String,
  // A whole number of the action's (likes) or an amount (a balance's), drawn as the count's compact text.
  count: Number? = null,
  active: Boolean = false,
  tint: Tone = Tone.primary,
  popOnActivate: Boolean = false,
  rollCount: Boolean = false,
  loading: Boolean = false,
  onPress: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
  // `.onLongPress { }`: a hold runs it (a reaction picker over the like) and not the press.
  onLongPress: (() -> Unit)? = null,
) {
  val format = LocalCountFormat.current
  val look = LocalEngagementLook.current
  val touch = adaptiveTouch && !LocalButtonGroup.current
  val glyph = if (active) Icons.active(icon) else icon
  val pop = remember { androidx.compose.animation.core.Animatable(1f) }
  var pressedOn by remember { mutableStateOf(false) }
  val shown = count?.let { kotlin.math.round(it.toDouble()).toLong() }?.takeIf { it != 0L || look.showZero }
  /** The count's text a press found, which the count rolls from once the press changes it. */
  var pressedText by remember { mutableStateOf<String?>(null) }
  val reduceMotion = Environment.accessibilityReduceMotion
  // The pop plays when a press turns the action on (not when the props arrive on: a liked post's first frame, a refetch), on
  // `EngagementMotion.pop`, and never with the system's animations off. Turned off (an unlike, or a like the server refused and the
  // write rolled back), a pop still playing stops at rest: this effect is cancelled by the change, which left the glyph mid-pop.
  androidx.compose.runtime.LaunchedEffect(active) {
    if (popOnActivate && active && pressedOn && !reduceMotion) {
      pop.snapTo(0f)
      pop.animateTo(1f, EngagementMotion.pop)
    } else if (pop.value < 1f) {
      pop.snapTo(1f)
    }
    pressedOn = false
  }
  // The Button's content: the glyph (or Bloom's spinner while busy) and the count, in the Button's ink.
  val content: @Composable () -> Unit = {
    val color = currentForeground
    val glyphBox: @Composable () -> Unit = {
      Box(Modifier.size(look.icon.dp), contentAlignment = Alignment.Center) {
        if (loading) {
          SpinnerIcon(size = 16.dp, tint = color)
        } else {
          val t = pop.value
          if (t < 1f) {
            // The ring bursts from 0.4 to 1.6 and fades from 0.6.
            Canvas(Modifier.size(look.icon.dp)) {
              val r = size.minDimension / 2 * (0.4f + 1.2f * t)
              drawCircle(color, radius = r, alpha = 0.6f * (1f - t), style = Stroke(width = 2.dp.toPx()))
            }
          }
          val scale = if (t < 1f) popScale(t) else 1f
          Icon(glyph, look.icon, color, Modifier.graphicsLayer { scaleX = scale; scaleY = scale })
        }
      }
    }
    val countView: @Composable () -> Unit = {
      if (shown != null) {
        RollingCount(format(shown), shown, color, active, look.countSize, rollFrom = pressedText, onRolled = { pressedText = null })
      }
    }
    if (look.vertical) {
      Column(
        modifier = if (touch) Modifier.padding(vertical = 4.dp) else Modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(ENGAGEMENT_COUNT_GAP.dp),
      ) {
        glyphBox()
        countView()
      }
    } else {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(ENGAGEMENT_COUNT_GAP.dp)) {
        glyphBox()
        countView()
      }
    }
  }
  Button(
    content = content,
    onPress = if (loading) ({}) else if (onPress == null) null else ({
      pressedOn = !active
      if (rollCount) pressedText = shown?.let(format)
      onPress()
    }),
    size = ButtonSize.compact,
    style = ButtonStyle.plain,
    // The neutral ink at rest, the tone's when on; over a picture, at rest, the media's ink.
    tint = if (active) tint else Tone.neutral,
    foreground = if (look.onImage && !active) MediaTokens.ink else null,
    label = label,
    modifier = if (look.vertical && !touch) modifier.widthIn(min = ENGAGEMENT_TARGET.dp) else modifier,
    onLongPress = onLongPress,
    // A fixed height also opts out of Button's minimum width. Let it measure a full touch
    // target around the glyph and the count at the reader's text size. Compact the side
    // padding so five actions with counts still fit a 320 dp phone's post column.
    height = when {
      touch -> null
      look.vertical -> maxOf(ENGAGEMENT_TARGET.dp, look.icon.dp + 8.dp + if (shown != null) (ENGAGEMENT_COUNT_GAP + ENGAGEMENT_COUNT_LINE).dp else 0.dp)
      else -> look.icon.dp + 4.dp
    },
    padding = if (touch && !look.vertical) ENGAGEMENT_TOUCH_PADDING.dp else ENGAGEMENT_BLEED.dp,
  )
}

/**
 * The count, rolled 10 up (or down) when a press changed it (`EngagementCountRoll`): from [rollFrom], the
 * text the press found, to [text], the new value in and the old one out. A change no press made (a
 * refetch, a recycled row) is drawn at once.
 */
@Composable @androidx.compose.ui.UiComposable
private fun RollingCount(
  text: String,
  value: Long,
  color: Color,
  active: Boolean,
  fontSize: androidx.compose.ui.unit.TextUnit = Font.sm.fontSize,
  rollFrom: String? = null,
  onRolled: () -> Unit = {},
) {
  val style = androidx.compose.ui.text.TextStyle(
    fontFamily = BloomFonts.sans(),
    fontSize = fontSize,
    fontFeatureSettings = "tnum",
    fontWeight = if (active) androidx.compose.ui.text.font.FontWeight(600) else null,
    color = color,
    // Bloom's count writes no line height: the face's own line with its padding, as React
    // Native lays it out (it was 41 px tall here and 51 in React Native).
    platformStyle = @Suppress("DEPRECATION") androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = true),
  )
  var previous by remember { mutableStateOf(text to value) }
  val roll = remember { androidx.compose.animation.core.Animatable(1f) }
  var shownOld by remember { mutableStateOf<String?>(null) }
  var up by remember { mutableStateOf(true) }
  androidx.compose.runtime.LaunchedEffect(text) {
    if (previous.first != text) {
      val from = rollFrom
      val old = previous
      previous = text to value
      if (from != null && from != text) {
        up = value > old.second
        shownOld = from
        onRolled()
        roll.snapTo(0f)
        roll.animateTo(1f, EngagementMotion.roll)
        shownOld = null
      }
    }
  }
  val t = roll.value
  val d = ROLL_DISTANCE * (if (up) 1 else -1)
  Box(Modifier.clipToBounds()) {
    val old = shownOld
    if (old != null && t < 1f) {
      BasicText(old, Modifier.graphicsLayer { translationY = -d * t * density; alpha = 1f - t }, style = wholePx(style))
    }
    BasicText(text, Modifier.graphicsLayer { translationY = if (t < 1f) d * (1f - t) * density else 0f; alpha = if (t < 1f) t else 1f }, style = wholePx(style))
  }
}

// ---- effects -------------------------------------------------------------------------

/** `.onChange(of: v) { old, new in … }`: after a composition that changed `value`. */
@Composable @androidx.compose.ui.UiComposable
fun <T> OnChange(value: T, action: (T, T) -> Unit) {
  val last = remember { arrayOfNulls<Any?>(1).also { it[0] = value } }
  // A throw of the action goes to the `ErrorBoundary` around the view, as the DOM's `onChange` effect's does; outside one it is thrown.
  val failure = LocalBoundaryFailure.current
  SideEffect {
    @Suppress("UNCHECKED_CAST")
    val old = last[0] as T
    if (old != value) {
      last[0] = value
      if (failure == null) action(old, value)
      else try {
        action(old, value)
      } catch (e: Exception) {
        failure(e)
      }
    }
  }
}


/** A colour at a point along a gradient, from 0 (its start) to 1 (its end): SwiftUI's `Gradient.Stop`. */
data class GradientStop(val color: Color, val location: Float)

/**
 * The stops a gradient draws, as the TS runtime's `gradientStops`: [colors] evenly spaced from the
 * first at 0 to the last at 1, or [stops] clamped to [0, 1] and kept in order (a stop before the
 * one ahead of it is at that one's location).
 */
internal fun gradientStops(colors: List<Color>?, stops: List<GradientStop>?): List<Pair<Float, Color>> {
  val given = stops ?: colors.orEmpty().let { list ->
    val last = list.size - 1
    list.mapIndexed { i, c -> GradientStop(c, if (last <= 0) 0f else i.toFloat() / last) }
  }
  var previous = 0f
  return given.map { stop ->
    previous = maxOf(previous, stop.location.coerceIn(0f, 1f))
    previous to stop.color
  }
}

/**
 * `LinearGradient(colors:startPoint:endPoint:)` / `LinearGradient(stops:…)` (SwiftUI's): its colours
 * from [startPoint] to [endPoint] of its box (unit points, as `Anchor`'s), drawn as the box is
 * drawn, so it follows its size. It takes the space it is given, as SwiftUI's gradient does, but
 * for a side its frame sets (the frame comes first in [modifier]).
 */
@Composable @androidx.compose.ui.UiComposable
fun LinearGradient(
  startPoint: Anchor,
  endPoint: Anchor,
  colors: List<Color>? = null,
  stops: List<GradientStop>? = null,
  modifier: Modifier = Modifier,
) {
  val drawn = remember(colors, stops) { gradientStops(colors, stops) }
  Box(
    StackFill.then(modifier).fillMaxSize().drawBehind {
      val first = drawn.firstOrNull() ?: return@drawBehind
      val start = Offset(startPoint.origin.pivotFractionX * size.width, startPoint.origin.pivotFractionY * size.height)
      val end = Offset(endPoint.origin.pivotFractionX * size.width, endPoint.origin.pivotFractionY * size.height)
      // One colour, or no direction: the first colour over the whole box.
      if (drawn.size == 1 || start == end) {
        drawRect(first.second)
        return@drawBehind
      }
      drawRect(androidx.compose.ui.graphics.Brush.linearGradient(*drawn.toTypedArray(), start = start, end = end))
    },
  )
}

/** SwiftUI's `UnitPoint(x:y:)`: a point of a box by its fractions, a `RadialGradient`'s centre off the named points. */
@androidx.compose.runtime.Immutable
data class UnitPoint(val x: Double, val y: Double)

/** `RadialGradient(…, center: .topLeading, …)`: the named unit point's fractions, as `Anchor`'s. */
@Composable @androidx.compose.ui.UiComposable
fun RadialGradient(
  center: Anchor,
  startRadius: Double,
  endRadius: Double,
  colors: List<Color>? = null,
  stops: List<GradientStop>? = null,
  modifier: Modifier = Modifier,
) = RadialGradient(
  UnitPoint(center.origin.pivotFractionX.toDouble(), center.origin.pivotFractionY.toDouble()),
  startRadius,
  endRadius,
  colors,
  stops,
  modifier,
)

/**
 * `RadialGradient(colors:center:startRadius:endRadius:)` / `RadialGradient(stops:…)` (SwiftUI's): its colours in circles round
 * [center] (a unit point of its box, by its fractions), the first at [startRadius] dp from it and the last at [endRadius], the last
 * colour past it. It takes the space it is given, as [LinearGradient] does. One colour, or no ring, paints the first colour.
 */
@Composable @androidx.compose.ui.UiComposable
fun RadialGradient(
  center: UnitPoint,
  startRadius: Double,
  endRadius: Double,
  colors: List<Color>? = null,
  stops: List<GradientStop>? = null,
  modifier: Modifier = Modifier,
) {
  val drawn = remember(colors, stops) { gradientStops(colors, stops) }
  Box(
    StackFill.then(modifier).fillMaxSize().drawBehind {
      val first = drawn.firstOrNull() ?: return@drawBehind
      val start = startRadius.coerceAtLeast(0.0).dp.toPx()
      val end = endRadius.dp.toPx().coerceAtLeast(start)
      if (drawn.size == 1 || end <= 0f) {
        drawRect(first.second)
        return@drawBehind
      }
      // Compose's radial brush runs from the centre: each location carried between the two radii, as a fraction of the outer one.
      val rings = drawn.map { (at, color) -> (start + at * (end - start)) / end to color }
      val origin = Offset(center.x.toFloat() * size.width, center.y.toFloat() * size.height)
      drawRect(androidx.compose.ui.graphics.Brush.radialGradient(*rings.toTypedArray(), center = origin, radius = end))
    },
  )
}

/**
 * How much of an `EdgeScrim`'s colour survives down its ramp, 17 stops from its solid edge:
 * smoothstep, as Bloom's `EdgeScrim.tsx` draws it (`SCRIM_STOPS`, rounded to 4 places).
 */
private fun scrimStops(toolbar: Boolean) = List(17) { i ->
  val t = i / 16f
  // Hold the surface under a toolbar's title, then ease out to its foot. Other scrims keep their symmetric smoothstep.
  val u = if (toolbar) t * t * t else t
  t to (kotlin.math.round((1f - u * u * (3f - 2f * u)) * 1e4f) / 1e4f)
}

private val ScrimStops = scrimStops(toolbar = false)
private val ToolbarScrimStops = scrimStops(toolbar = true)

@Composable @androidx.compose.ui.UiComposable
internal fun ToolbarEdgeScrim(color: Color, modifier: Modifier) {
  GradientScrim(Edge.top, color, modifier, ToolbarScrimStops)
}

/**
 * `EdgeScrim(.bottom)` (Bloom's `EdgeScrim`): [color] solid at [edge] (`top` or `bottom`) and fading
 * to nothing at the other, a vertical gradient with Bloom's smoothstep stops, the colour's own alpha
 * kept under each stop's. It spans the width it is given, a side its frame sets winning (the frame
 * comes first in [modifier]); its height is its frame's. It fades from the surface it is drawn on
 * ([Colors.surfaceFill]) unless `.color(…)` names a colour.
 */
@Composable @androidx.compose.ui.UiComposable
fun EdgeScrim(edge: Edge = Edge.top, color: Color = Colors.surfaceFill, modifier: Modifier = Modifier) {
  GradientScrim(edge, color, modifier, ScrimStops)
}

@Composable @androidx.compose.ui.UiComposable
private fun GradientScrim(edge: Edge, color: Color, modifier: Modifier, profile: List<Pair<Float, Float>>) {
  val bottom = edge == Edge.bottom
  val stops = remember(color, bottom, profile) {
    val drawn = profile.map { (at, alpha) ->
      (if (bottom) 1f - at else at) to color.copy(alpha = color.alpha * alpha)
    }
    (if (bottom) drawn.reversed() else drawn).toTypedArray()
  }
  Box(
    modifier.fillMaxWidth().drawBehind {
      drawRect(androidx.compose.ui.graphics.Brush.verticalGradient(*stops))
    },
  )
}

/**
 * `FollowButton($following, { label:, followingLabel: })` (Bloom's `media-header` FollowButton):
 * Bloom's one [Button] as a toggle whose label slides from [label] to [followingLabel], 8 points
 * and a fade over 180 ms. It is `solid` and `action` by default (the glass base in the theme's
 * tertiary, its label the tertiary's own ink), at `sm`, its label semibold (the Button's own `.weight`, the old kit's
 * `FollowLabel`); every size, shape, base and the label's type are the Button's, and while
 * [following] it is the neutral glass. A press writes the binding's opposite; a disabled or loading one takes no
 * press. Its label is the longer word's width, so it does not jump as it toggles.
 */
@Composable @androidx.compose.ui.UiComposable
fun FollowButton(
  following: Binding<Boolean>,
  label: String = "Follow",
  followingLabel: String = "Following",
  accessibilityLabel: String? = null,
  accessibilityHint: String? = null,
  disabled: Boolean = false,
  style: ButtonStyle = ButtonStyle.solid,
  tint: Tone = Tone.action,
  size: FollowButtonSize = FollowButtonSize.sm,
  loading: Boolean = false,
  modifier: Modifier = Modifier,
  // The label's weight, the Button's own `.weight`: semibold by default, as the old kit's `FollowLabel`.
  weight: FontWeight? = Weight.semibold,
) {
  val on = following.get()
  val progress by androidx.compose.animation.core.animateFloatAsState(
    if (on) 1f else 0f,
    tween(180),
    label = "follow",
  )
  // The Button's three sizes (ADR 0015), so a Follow stands as high as the Buttons beside it: sm compact, md regular, lg large.
  val rung = when (size) {
    FollowButtonSize.sm -> ButtonSize.compact
    FollowButtonSize.md -> ButtonSize.regular
    FollowButtonSize.lg -> ButtonSize.large
  }
  val inert = disabled || loading
  val describe = accessibilityLabel ?: label
  // The one Button (ADR 0015): its height, padding, shape, glass base, spinner and press are the Button's; Follow is the style and tint
  // it is given (the glass in the theme's soft tint by default), Following the neutral glass, as Edit Profile is. The toggle only lays its
  // two words in the label, the button's own type and ink.
  Button(
    content = {
      val (font, rungWeight) = buttonType(rung)
      val text = font.copy(color = currentForeground, fontWeight = weight ?: rungWeight)
      // Both labels laid out: the label is the longer one's width; each slides and fades by progress.
      Box(Modifier.clipToBounds(), contentAlignment = Alignment.Center) {
        BasicText(
          label,
          style = wholePx(text),
          maxLines = 1,
          modifier = Modifier.graphicsLayer {
            alpha = 1f - progress
            translationY = -8.dp.toPx() * progress
          },
        )
        BasicText(
          followingLabel,
          style = wholePx(text),
          maxLines = 1,
          modifier = Modifier.graphicsLayer {
            alpha = progress
            translationY = 8.dp.toPx() * (1f - progress)
          },
        )
      }
    },
    onPress = { if (!inert) following.set(!on) },
    size = rung,
    style = if (on) ButtonStyle.glass else style,
    tint = if (on) Tone.neutral else tint,
    loading = loading,
    weight = weight,
    disabled = disabled,
    modifier = modifier
      .semantics(mergeDescendants = true) {
        contentDescription = describe
        role = Role.Switch
        toggleableState = androidx.compose.ui.state.ToggleableState(on)
        if (inert) disabled()
        // Android's hint is the action's label ("double-tap to …").
        if (!inert) onClick(label = accessibilityHint) { following.set(!on); true }
      },
  )
}

/**
 * Where a `Task { }` outside any view runs (a plain function's fire-and-forget request, as the
 * TypeScript runtime starts one and lets it finish): on the main thread, as a view's own scope, and
 * no failure of one cancels another.
 */
val bloomDetachedTasks: kotlinx.coroutines.CoroutineScope =
  kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.Main.immediate)
