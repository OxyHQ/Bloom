package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.ui.draw.alpha
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.ParentDataModifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding
import kotlin.math.roundToInt
import kotlinx.coroutines.launch

/** `Tabs(…).style(…)`: Bloom's tab strip styles (`spec`'s `tabsStyle`). */
enum class TabsStyle { underline, pill, filled }

/**
 * `Tabs(…).pressOpenTab(…)`: what pressing the open tab does (`spec`'s `pressOpenTab`). `report`
 * sets the selection to it again; `reselect` reselects the screen ([LocalScreenReselect]) instead.
 */
enum class PressOpenTab { report, reselect }

/**
 * The screen's reselect (Bloom's `useScreenReselect`): its content back to the top, reloaded there.
 * A screen that has one provides it; with none, reselecting the open tab does nothing, as on React.
 */
val LocalScreenReselect = staticCompositionLocalOf<(() -> Unit)?> { null }

/**
 * What a tab's page scrolls (its lists, `VirtualList`): the one request that takes the page back to its very top, its header and tabs above
 * the first row included ([toTop]). The tab pressed again (`Tab.onReselect`) makes it, and only a page already at its top runs the reselect,
 * as the web's `Navigator.scrollToTop()` before it; the screen's own views make it with `@Environment(\.scrollToTop)` ([Environment.scrollToTop]).
 * The page's own list is the first registered that is in sight (a list nested in a row registers after it; a tab kept by `TabContent` and out of
 * sight is not the page's list while another is shown).
 *
 * Its sibling, `@Environment(\.scrollTo)` ([toRow], [Environment.scrollTo]), takes the list that holds a row to that row. Every screen of a stack
 * has targets for it: a tab's page, the root of a stack with no tabs, a screen pushed or a sheet of the stack. [top] is false for those that are
 * not a tab's page: their lists answer `\.scrollTo` alone, and `\.scrollToTop` does there what it did before, nothing.
 */
class TabScrollTargets(val top: Boolean = true) {
  /**
   * One list: whether it is at its top, taking it there, and whether it is in sight; whether it holds a row by its id (its key: `.itemKey`, else
   * an `Identifiable` item's `id`), and taking it to that row.
   */
  class Target(
    val atTop: () -> Boolean,
    val toTop: suspend () -> Unit,
    val visible: () -> Boolean = { true },
    val holds: (String) -> Boolean = { false },
    val toRow: suspend (String) -> Unit = {},
  )

  private val targets = mutableListOf<Target>()

  fun add(target: Target) { targets.add(target) }

  fun remove(target: Target) { targets.remove(target) }

  /** The page's own list: the first registered that is in sight, else the first. */
  val main: Target? get() = targets.firstOrNull { it.visible() } ?: targets.firstOrNull()

  /** Whether the page is at its top: true with nothing that scrolls. */
  fun atTop(): Boolean = main?.atTop?.invoke() ?: true

  /** The page back at its very top, animated: whether it was away from it (nothing to do at the top). */
  suspend fun toTop(): Boolean {
    val list = main ?: return false
    if (list.atTop()) return false
    list.toTop()
    return true
  }

  /** The list that holds the row [id] now: the first in sight that does, else any that does; none when no list holds it. */
  fun holding(id: String): Target? = targets.firstOrNull { it.visible() && it.holds(id) } ?: targets.firstOrNull { it.holds(id) }

  /** The list that holds the row [id] taken to it, animated: whether one held it (none: nothing moves, and nothing is kept for later). */
  suspend fun toRow(id: String): Boolean {
    val list = holding(id) ?: return false
    list.toRow(id)
    return true
  }
}

/** The scroll targets of the tab's page a list is drawn in; none outside a tab bar's pages. */
val LocalTabScroll = staticCompositionLocalOf<TabScrollTargets?> { null }

private class TabsState(val selection: Binding<*>, val style: TabsStyle, val pressOpenTab: PressOpenTab)

private val LocalTabs = staticCompositionLocalOf<TabsState?> { null }

/** A tab's value, in its parent data (shared with the grid's), for the strip to find the chosen tab. */
private class TabValue(val value: Any?) : ParentDataModifier {
  override fun Density.modifyParentData(parentData: Any?): Any = ((parentData as? FlexItem) ?: FlexItem()).also { it.tag = value }
}

/**
 * `hairlineOn(theme, parent)`: the hairline that reads on `parent`, the text colour mixed over it
 * (14% light, 20% dark), each channel rounded as JS's `Math.round` rounds it (Bloom's
 * `styles/surface-levels.ts`).
 */
internal fun hairlineOn(parent: Color, text: Color, dark: Boolean): Color {
  val a = if (dark) 0.2 else 0.14
  fun ch(x: Float, y: Float): Float = Math.floor(y * 255.0 * a + x * 255.0 * (1 - a) + 0.5).toFloat() / 255f
  return Color(ch(parent.red, text.red), ch(parent.green, text.green), ch(parent.blue, text.blue))
}

/**
 * Bloom's `Tabs` (`src/tabs/Tabs.tsx`), its underline style: the tabs in a row 4 dp apart, a 1 dp
 * baseline across the strip in the hairline of the surface it sits on, and over it the chosen tab's
 * indicator in the primary colour: 3 dp high with its top corners rounded and its foot flat, the
 * width of the tab's label (the tab less its padding), under it as the original app's underline, sliding
 * to the tab chosen next and taking its width there, its leading edge a little ahead of its trailing one,
 * as Material 3's motion (at once with the system's animations off), as the DOM's (`app-nodes.ts`). A tab's press sets
 * `selection` (a press on the open tab as `pressOpenTab` says). `fullWidth` shares the strip's
 * width among the tabs; otherwise a strip wider than its room scrolls sideways (Tabs.tsx's
 * horizontal `ScrollArea`), the chosen tab brought into view, centred where it can be. `separator`
 * `none` draws no baseline (a row around the strip that draws the rule itself, a card's header).
 */
@Composable @androidx.compose.ui.UiComposable
fun <V> Tabs(
  selection: Binding<V>,
  style: TabsStyle = TabsStyle.underline,
  fullWidth: Boolean = false,
  pressOpenTab: PressOpenTab = PressOpenTab.report,
  separator: GroupedSeparator = GroupedSeparator.line,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val state = remember(selection, style, pressOpenTab) { TabsState(selection, style, pressOpenTab) }
  val dark = LocalDark.current
  val baseline = hairlineOn(LocalBacking.current ?: Colors.page, Colors.foreground, dark)
  val underline = Colors.primary
  val chosen = selection.value
  // The indicator's two edges: each glides on its own, the one on the side it travels to a little ahead (Material 3's stretch).
  val indicatorL = remember { Animatable(Float.NaN) }
  val indicatorR = remember { Animatable(Float.NaN) }
  val density = androidx.compose.ui.platform.LocalDensity.current.density
  // The chosen tab's place in the row and its width (the strip's sideways scroll follows it), and where the indicator stands under it.
  var target by remember { mutableStateOf<Pair<Float, Float>?>(null) }
  var mark by remember { mutableStateOf<Pair<Float, Float>?>(null) }
  val still = rememberAnimationsOff()
  LaunchedEffect(mark) {
    val (x, w) = mark ?: return@LaunchedEffect
    if (indicatorL.value.isNaN() || still) {
      indicatorL.snapTo(x)
      indicatorR.snapTo(x + w)
      return@LaunchedEffect
    }
    // From where it is drawn (mid-glide too: an Animatable retargets from its value), longer the farther it goes.
    val from = (indicatorL.value + indicatorR.value) / 2f
    val distance = kotlin.math.abs(x + w / 2f - from) / density
    val total = minOf(INDICATOR_LONG_MS, INDICATOR_MS + (distance / 10f).toInt())
    val edge = (total * (1f - INDICATOR_LEAD)).toInt()
    val lag = total - edge
    val ahead = tween<Float>(edge, easing = EMPHASIZED)
    val behind = tween<Float>(edge, delayMillis = lag, easing = EMPHASIZED)
    val right = x + w / 2f >= from
    launch { indicatorL.animateTo(x, if (right) behind else ahead) }
    launch { indicatorR.animateTo(x + w, if (right) ahead else behind) }
  }
  val underlined = style == TabsStyle.underline
  // `.separator(.none)`: no baseline (the row around the strip draws the rule); the indicator stands on the strip's foot.
  val baselined = underlined && separator != GroupedSeparator.none
  // The strip's room, and its sideways scroll when its tabs need more (not with `fullWidth`).
  val scroll = rememberScrollState()
  var viewport by remember { mutableStateOf(0) }
  var revealed by remember { mutableStateOf(false) }
  LaunchedEffect(target, viewport) {
    val (x, w) = target ?: return@LaunchedEffect
    if (fullWidth || viewport <= 0) return@LaunchedEffect
    val centred = tabRevealOffset(x, w, viewport, scroll.maxValue)
    if (!revealed) {
      scroll.scrollTo(centred)
      revealed = true
    } else {
      scroll.animateScrollTo(centred)
    }
  }
  val room = if (fullWidth) {
    modifier
  } else {
    modifier.fillMaxWidth().scrollRoom().onSizeChanged { viewport = it.width }.horizontalScroll(scroll)
  }
  CompositionLocalProvider(LocalTabs provides state) {
    Layout(
      content = content,
      modifier = room.drawBehind {
        if (!underlined) return@drawBehind
        if (baselined) {
          val line = 1.dp.toPx()
          drawRect(baseline, Offset(0f, size.height - line), Size(size.width, line))
        }
        // Before its first glide it stands where this layout pass put it (`mark`), so the strip's first frame has it under the chosen tab.
        val first = if (indicatorL.value.isNaN()) mark else null
        val x = first?.first ?: indicatorL.value
        val w = first?.second ?: (indicatorR.value - indicatorL.value)
        if (!x.isNaN() && !w.isNaN() && w > 0f) {
          // On the baseline, its top corners rounded and its foot flat.
          val bar = INDICATOR_HEIGHT.toPx()
          val corner = CornerRadius(bar, bar)
          val shape = RoundRect(x, size.height - bar, x + w, size.height, corner, corner, CornerRadius.Zero, CornerRadius.Zero)
          drawPath(Path().apply { addRoundRect(shape) }, underline)
        }
      },
    ) { measurables, constraints ->
      val gap = 4.dp.roundToPx()
      val line = if (baselined) 1.dp.toPx() else 0f
      val n = measurables.size
      val share = if (fullWidth && n > 0 && constraints.hasBoundedWidth) (constraints.maxWidth - gap * (n - 1)) / n else -1
      val child = Constraints(
        minWidth = if (share >= 0) share else 0,
        maxWidth = if (share >= 0) share else Constraints.Infinity,
        maxHeight = constraints.maxHeight,
      )
      val placeables = measurables.map { it.measure(child) }
      val rowW = placeables.sumOf { it.width } + if (n > 1) gap * (n - 1) else 0
      // The strip runs the container's width (`flexGrow: 1`): its baseline does too.
      val width = (if (constraints.hasBoundedWidth) maxOf(rowW, constraints.maxWidth) else rowW).coerceIn(constraints.minWidth, constraints.maxWidth)
      val tallest = placeables.maxOfOrNull { it.height } ?: 0
      val height = maxOf(tallest + line.roundToInt(), constraints.minHeight).coerceAtMost(constraints.maxHeight)
      var chosenPlace: Pair<Float, Float>? = null
      val xs = IntArray(n)
      var x = 0
      for (i in 0 until n) {
        xs[i] = x
        if ((measurables[i].parentData as? FlexItem)?.tag == chosen) chosenPlace = x.toFloat() to placeables[i].width.toFloat()
        x += placeables[i].width + gap
      }
      if (chosenPlace != target) target = chosenPlace
      // The indicator: the chosen label's width (the tab less its padding at each side), under it, as the original app's underline.
      val pad = UNDERLINE_TRIGGER.paddingX.toPx()
      val under = chosenPlace?.let { (at, w) ->
        val label = (w - pad * 2f).coerceAtLeast(0f)
        (at + pad) to label
      }
      if (under != mark) mark = under
      layout(width, height) {
        // Centred in the box above the baseline (`alignItems: center` inside the border).
        val inner = height - line
        for (i in 0 until n) {
          val y = gridRound((inner - placeables[i].height) / 2f).toInt()
          placeables[i].placeRelative(xs[i], y)
        }
      }
    }
  }
}

/**
 * Bloom's `TabItem(value, label)` in a [Tabs]: its label centred, the chosen tab's in the
 * strip's chosen ink (`primary-text`) and the others' in the text colour; a press chooses it.
 * `.icon(.name)` puts the glyph before the label, 18 across and 6 from it, in the label's ink
 * (the DOM's `bl-tabitem-icon`).
 * The label's type is the item's `.font`/`.weight`/`.leading`, else the strip's (medium when
 * chosen, regular otherwise).
 */
@Composable @androidx.compose.ui.UiComposable
fun TabItem(
  value: Any?,
  label: String,
  font: TextStyle? = null,
  weight: FontWeight? = null,
  leading: TextUnit = TextUnit.Unspecified,
  count: Long = 0L,
  icon: IconData? = null,
  modifier: Modifier = Modifier,
) {
  val tabs = LocalTabs.current
  val chosen = tabs?.selection?.value == value
  val ink = if (chosen) Colors.primaryText else Colors.foreground
  val reselect = LocalScreenReselect.current
  @Suppress("UNCHECKED_CAST")
  val select = {
    if (chosen && tabs?.pressOpenTab == PressOpenTab.reselect) {
      reselect?.invoke()
    } else {
      (tabs?.selection as? Binding<Any?>)?.set?.invoke(value)
    }
  }
  val geometry = triggerGeometry(tabs?.style ?: TabsStyle.underline)
  Box(
    modifier
      .then(TabValue(value))
      .clickable(interactionSource = null, indication = null) { select() }
      .then(if (adaptiveTouch) Modifier.sizeIn(minWidth = ChromeMetrics.touchTarget, minHeight = ChromeMetrics.touchTarget) else Modifier)
      // The trigger's own padding (Tabs.tsx's `GEOMETRY`), inside its press.
      .padding(horizontal = geometry.paddingX, vertical = geometry.paddingY),
    contentAlignment = Alignment.Center,
  ) {
    androidx.compose.foundation.layout.Row(
      horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(geometry.countGap),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      androidx.compose.foundation.layout.Row(
        horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(TAB_ICON_GAP),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        if (icon != null) Icon(icon, TAB_ICON_SIZE, foreground = ink)
        Text(
          label,
          font = font ?: Font.body,
          weight = weight ?: if (chosen) Weight.medium else Weight.regular,
          leading = leading,
          foreground = ink,
          lines = 1L,
        )
      }
      if (count > 0L) TabCount(count, chosen)
    }
  }
}

/** A tab's glyph (the DOM's `pathSvg(d, 18)`) and its gap to the label (`.bl-tabitem`'s 6). */
private val TAB_ICON_SIZE = 18.dp
private val TAB_ICON_GAP = 6.dp

/**
 * A trigger's geometry (Tabs.tsx's `GEOMETRY`): `underline` 10 across and 8 down with 10 between
 * its label and count; `pill` and `filled` 8 across, 5 down and 4 between.
 */
private class TriggerGeometry(val paddingX: Dp, val paddingY: Dp, val countGap: Dp)

private val UNDERLINE_TRIGGER = TriggerGeometry(10.dp, 8.dp, 10.dp)
private val PILL_TRIGGER = TriggerGeometry(8.dp, 5.dp, 4.dp)

private fun triggerGeometry(style: TabsStyle): TriggerGeometry =
  if (style == TabsStyle.underline) UNDERLINE_TRIGGER else PILL_TRIGGER
/** Above this a count is "99+", so a large tally cannot stretch a tab. */
private const val MAX_COUNT = 99L

/**
 * A tab's count (Bloom's Tabs, `resolveTabsPaint`): radius 4, 4 across and 1 down, in
 * `caption-1-medium`; the chosen tab's on `primarySubtle` in its label's ink, the others' on
 * `backgroundTertiary` (the popover fill) in the text colour, the whole badge at 50%.
 */
@Composable @androidx.compose.ui.UiComposable
private fun TabCount(count: Long, chosen: Boolean) {
  val shape = androidx.compose.foundation.shape.RoundedCornerShape(4.dp)
  Box(
    Modifier
      .alpha(if (chosen) 1f else 0.5f)
      .background(if (chosen) BloomTheme.palette.primarySubtle else Colors.popover, shape)
      .padding(horizontal = 4.dp, vertical = 1.dp),
  ) {
    Text(
      if (count > MAX_COUNT) "$MAX_COUNT+" else count.toString(),
      font = Font.caption1,
      weight = Weight.medium,
      foreground = if (chosen) Colors.primaryText else Colors.foreground,
      lines = 1L,
    )
  }
}

/**
 * The indicator's glide (the DOM's `indicatorGlide`): the emphasised curve, 250 ms for a neighbouring tab and a millisecond more for every 10 dp it goes,
 * 400 ms at most; the trailing edge starts a fifth of it after the leading one.
 */
private const val INDICATOR_MS = 250
private const val INDICATOR_LONG_MS = 400
private const val INDICATOR_LEAD = 0.2f
private val EMPHASIZED = CubicBezierEasing(0.2f, 0f, 0f, 1f)

/** The indicator's height: 3 dp. */
private val INDICATOR_HEIGHT = 3.dp

/** Whether the person turned the system's animations off (the animator duration scale at 0): Android's reduced motion. */
@Composable @androidx.compose.ui.UiComposable
private fun rememberAnimationsOff(): Boolean {
  val context = LocalContext.current
  return remember(context) {
    android.provider.Settings.Global.getFloat(
      context.contentResolver,
      android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,
      1f,
    ) == 0f
  }
}

/**
 * A strip's room for its sideways scroll: a parent that gives it unbounded width (a horizontal
 * scroll, a row that measures its children unbounded) gives it the tabs' own width, so there is
 * nothing to scroll and Compose's scroll is never measured with an infinite width (which throws).
 */
private fun Modifier.scrollRoom(): Modifier = layout { measurable, constraints ->
  val room = if (constraints.hasBoundedWidth) {
    constraints
  } else {
    val w = measurable.maxIntrinsicWidth(constraints.maxHeight).coerceAtLeast(constraints.minWidth)
    constraints.copy(maxWidth = w)
  }
  val placeable = measurable.measure(room)
  layout(placeable.width, placeable.height) { placeable.place(0, 0) }
}
