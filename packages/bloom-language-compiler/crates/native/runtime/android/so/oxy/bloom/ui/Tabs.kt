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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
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
 * baseline across the strip in the hairline of the surface it sits on, and the chosen tab's 2 dp
 * underline in the primary colour over it, sliding to a new tab in 200 ms. A tab's press sets
 * `selection` (a press on the open tab as `pressOpenTab` says). `fullWidth` shares the strip's
 * width among the tabs; otherwise a strip wider than its room scrolls sideways (Tabs.tsx's
 * horizontal `ScrollArea`), the chosen tab brought into view, centred where it can be.
 */
@Composable
fun <V> Tabs(
  selection: Binding<V>,
  style: TabsStyle = TabsStyle.underline,
  fullWidth: Boolean = false,
  pressOpenTab: PressOpenTab = PressOpenTab.report,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val state = remember(selection, style, pressOpenTab) { TabsState(selection, style, pressOpenTab) }
  val dark = LocalDark.current
  val baseline = hairlineOn(LocalBacking.current ?: Colors.background, Colors.foreground, dark)
  val underline = Colors.primary
  val chosen = selection.value
  val indicatorX = remember { Animatable(Float.NaN) }
  val indicatorW = remember { Animatable(Float.NaN) }
  var target by remember { mutableStateOf<Pair<Float, Float>?>(null) }
  LaunchedEffect(target) {
    val (x, w) = target ?: return@LaunchedEffect
    if (indicatorX.value.isNaN()) {
      indicatorX.snapTo(x)
      indicatorW.snapTo(w)
      return@LaunchedEffect
    }
    val spec = tween<Float>(200, easing = SLIDE)
    launch { indicatorX.animateTo(x, spec) }
    launch { indicatorW.animateTo(w, spec) }
  }
  val underlined = style == TabsStyle.underline
  // The strip's room, and its sideways scroll when its tabs need more (not with `fullWidth`).
  val scroll = rememberScrollState()
  var viewport by remember { mutableStateOf(0) }
  var revealed by remember { mutableStateOf(false) }
  LaunchedEffect(target, viewport) {
    val (x, w) = target ?: return@LaunchedEffect
    if (fullWidth || viewport <= 0) return@LaunchedEffect
    // Tabs.tsx's `revealTrigger`: the chosen tab centred in the room, within the scroll's range.
    val centred = (x - (viewport - w) / 2f).roundToInt().coerceIn(0, scroll.maxValue)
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
        val line = 1.dp.toPx()
        drawRect(baseline, Offset(0f, size.height - line), Size(size.width, line))
        val x = indicatorX.value
        val w = indicatorW.value
        if (!x.isNaN() && !w.isNaN()) {
          val bar = 2.dp.toPx()
          drawRect(underline, Offset(x, size.height - bar), Size(w, bar))
        }
      },
    ) { measurables, constraints ->
      val gap = 4.dp.roundToPx()
      val line = if (underlined) 1.dp.toPx() else 0f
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
 * The label's type is the item's `.font`/`.weight`/`.leading`, else the strip's (medium when
 * chosen, regular otherwise).
 */
@Composable
fun TabItem(
  value: Any?,
  label: String,
  font: TextStyle? = null,
  weight: FontWeight? = null,
  leading: TextUnit = TextUnit.Unspecified,
  count: Long = 0L,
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
      // The trigger's own padding (Tabs.tsx's `GEOMETRY`), inside its press.
      .padding(horizontal = geometry.paddingX, vertical = geometry.paddingY),
    contentAlignment = Alignment.Center,
  ) {
    androidx.compose.foundation.layout.Row(
      horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(geometry.countGap),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text(
        label,
        font = font ?: Font.body,
        weight = weight ?: if (chosen) Weight.medium else Weight.regular,
        leading = leading,
        foreground = ink,
        lines = 1L,
      )
      if (count > 0L) TabCount(count, chosen)
    }
  }
}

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
@Composable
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

/** Bloom's `MOTION.slide`: `ease`. */
private val SLIDE = CubicBezierEasing(0.25f, 0.1f, 0.25f, 1f)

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
