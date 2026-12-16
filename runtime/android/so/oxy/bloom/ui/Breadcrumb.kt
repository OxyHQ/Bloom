// `Breadcrumb(BreadcrumbItem(…)…)` on Android, as the DOM's `breadcrumb.ts` draws it (the kit's `breadcrumb/create-breadcrumb.tsx`):
//
//                xs          sm          md          lg
//   item h       44          44          44          44           (under a finger, as the web's coarse pointer: 24/26/28/32 else)
//   text         caption-1   body-2      body        headline     (regular)
//   icon         14          16          16          20
//   gap          2           4           4           4            (each side of the 12 chevron between items)
//
// The trail is one row, the current page last: each item is led by the chevron (the first one's left out), then its leading view, icon
// and title. A linked item opens its address (`.link`, the app's opener: its own routes in place), a pressed one runs its press (with a
// link, the press runs in place of the opening), the current page (`.active(true)`) is pressable by nothing, and an item that is neither
// is the secondary text. A trail too long for its row scrolls sideways; with `.collapses()` it folds its earliest ancestors into a `…`
// button whose menu lists them, keeping the current page readable (at least 64, or 40% of the row). `.hoverMenu { … }` is the menu of
// related pages a long press on the item opens (the web's opens under the pointer).
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

/** A breadcrumb's rung: its item's height (44 under a finger), title type, icon and the gap around a chevron. */
private class BreadcrumbGeometry(val height: Dp, val type: TextStyle, val icon: Dp, val gap: Dp)

private fun breadcrumbGeometry(size: ControlSize?): BreadcrumbGeometry = when (size) {
  ControlSize.xs -> BreadcrumbGeometry(44.dp, Font.caption1Regular, 14.dp, 2.dp)
  ControlSize.sm -> BreadcrumbGeometry(44.dp, Font.body2Regular, 16.dp, 4.dp)
  ControlSize.lg, ControlSize.xl -> BreadcrumbGeometry(44.dp, Font.headlineRegular, 20.dp, 4.dp)
  else -> BreadcrumbGeometry(44.dp, Font.bodyRegular, 16.dp, 4.dp)
}

/** What an item says and does, for the `…` menu of a folded trail. */
private class Crumb(val label: String, val activate: () -> Unit, val enabled: Boolean)

/** The items of the trail being composed, in order. */
private class CrumbCollector {
  val crumbs = ArrayList<Crumb>()
}

/** What a breadcrumb tells its items: its size, its separator, and where they register. */
private class BreadcrumbScope(val size: ControlSize?, val separator: (@Composable () -> Unit)?, val crumbs: CrumbCollector)

private val LocalBreadcrumb = staticCompositionLocalOf<BreadcrumbScope?> { null }

/** The trail's composing pass: new on every pass, so an item whose arguments are unchanged registers again (`LocalMenuPass`'s rule). */
private val LocalBreadcrumbPass = compositionLocalOf { 0 }

/** The parts of a trail's row: the `…` button, the separator that leads an item, an item. */
private enum class BreadcrumbSlot { more, separator, item }

/**
 * Fits a suffix of ancestors in `available` (the kit's `collapsedAncestorCount`): how many of the first items fold into the `…` button.
 * The current page keeps at least 64, or 40% of the row.
 */
internal fun collapsedAncestorCount(widths: List<Int>, available: Int, trigger: Int, between: Int, least: Int): Int {
  if (widths.size < 2) return 0
  if (widths.any { it <= 0 } || available <= 0) return widths.size - 1
  val full = widths.sum() + between * (widths.size - 1)
  if (full <= available) return 0
  val current = minOf(widths.last(), maxOf(least, (available * 0.4f).toInt()))
  var remaining = available - trigger - between - current
  var hidden = widths.size - 1
  for (index in widths.size - 2 downTo 0) {
    val cost = widths[index] + between
    if (cost > remaining) break
    remaining -= cost
    hidden--
  }
  return hidden
}

/**
 * `Breadcrumb(BreadcrumbItem(…)…)`: the trail, the current page last. `size` is every item's that names none; `separatorView` sits
 * between items in place of the chevron; `collapses` folds the earliest ancestors into a menu when the row is too narrow.
 */
@Composable @androidx.compose.ui.UiComposable
fun Breadcrumb(
  vararg items: @Composable () -> Unit,
  size: ControlSize? = null,
  collapses: Boolean = false,
  separatorView: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val geometry = breadcrumbGeometry(size)
  val crumbs = CrumbCollector()
  val passes = remember { intArrayOf(0) }
  // How many ancestors the last layout folded: the `…` menu lists them.
  val folded = remember { mutableIntStateOf(0) }
  Layout(
    content = {
      CompositionLocalProvider(
        LocalBreadcrumb provides BreadcrumbScope(size, separatorView, crumbs),
        LocalBreadcrumbPass provides ++passes[0],
      ) {
        for (item in items) item()
        content?.invoke()
      }
      // After the items, so their crumbs are registered when the menu reads them.
      if (collapses) {
        Menu(
          trigger = {
            Box(Modifier.size(geometry.height).clip(RoundedCornerShape(6.dp)), contentAlignment = Alignment.Center) {
              Icon(Icons.more, foreground = Colors.foreground, modifier = Modifier.size(geometry.icon))
            }
          },
          label = so.oxy.bloom.std.BloomWords.showMore,
          modifier = Modifier.layoutId(BreadcrumbSlot.more),
        ) {
          for (crumb in crumbs.crumbs.take(folded.intValue)) {
            Item(crumb.label, disabled = !crumb.enabled, onPress = crumb.activate)
          }
        }
      }
    },
    modifier = modifier.then(if (collapses) Modifier else Modifier.horizontalScroll(rememberScrollState())),
  ) { measurables, constraints ->
    val gap = geometry.gap.roundToPx()
    val more = measurables.firstOrNull { it.layoutId == BreadcrumbSlot.more }
    // Each item with the separator that leads it.
    val steps = ArrayList<Pair<androidx.compose.ui.layout.Measurable?, androidx.compose.ui.layout.Measurable>>()
    var lead: androidx.compose.ui.layout.Measurable? = null
    for (m in measurables) {
      when (m.layoutId) {
        BreadcrumbSlot.separator -> lead = m
        BreadcrumbSlot.item -> {
          steps.add(lead to m)
          lead = null
        }
        else -> {}
      }
    }
    val available = if (constraints.hasBoundedWidth) constraints.maxWidth else Int.MAX_VALUE
    val height = geometry.height.roundToPx()
    var hidden = 0
    if (collapses && constraints.hasBoundedWidth && steps.size >= 2) {
      val widths = steps.mapIndexed { i, (sep, item) ->
        item.maxIntrinsicWidth(height) + if (i > 0) (sep?.maxIntrinsicWidth(height) ?: 0) + gap else 0
      }
      hidden = collapsedAncestorCount(widths, available, more?.maxIntrinsicWidth(height) ?: height, gap, 64.dp.roundToPx())
    }
    if (folded.intValue != hidden) folded.intValue = hidden
    val loose = Constraints(maxHeight = constraints.maxHeight)
    val placed = ArrayList<androidx.compose.ui.layout.Placeable>()
    var used = 0
    if (hidden > 0 && more != null) {
      val p = more.measure(loose)
      placed.add(p)
      used += p.width
    }
    for (i in hidden until steps.size) {
      val (sep, item) = steps[i]
      if (placed.isNotEmpty()) {
        if (sep != null) {
          val s = sep.measure(loose)
          used += gap
          placed.add(s)
          used += s.width
        }
        used += gap
      }
      // The current page gives way (its title ellipsized) when the row is narrower than the trail.
      val last = i == steps.size - 1
      val room = if (last && collapses && available != Int.MAX_VALUE) (available - used).coerceAtLeast(0) else Constraints.Infinity
      val p = item.measure(Constraints(maxWidth = room, maxHeight = constraints.maxHeight))
      placed.add(p)
      used += p.width
    }
    val rowHeight = maxOf(placed.maxOfOrNull { it.height } ?: 0, constraints.minHeight)
    val width = if (constraints.hasBoundedWidth && collapses) constraints.maxWidth.coerceAtLeast(constraints.minWidth) else maxOf(used, constraints.minWidth)
    layout(width, rowHeight) {
      var x = 0
      placed.forEachIndexed { i, p ->
        if (i > 0) x += gap
        p.placeRelative(x, (rowHeight - p.height) / 2)
        x += p.width
      }
    }
  }
}

/** The chevron (or the trail's own separator) that leads an item. */
@Composable @androidx.compose.ui.UiComposable
private fun BreadcrumbSeparator(separator: (@Composable () -> Unit)?) {
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  Box(Modifier.layoutId(BreadcrumbSlot.separator).widthIn(min = 12.dp), contentAlignment = Alignment.Center) {
    if (separator != null) {
      CompositionLocalProvider(LocalForeground provides Colors.muted) { separator() }
    } else {
      Icon(Icons.arrowRightS, foreground = Colors.muted, modifier = Modifier.size(12.dp).scale(if (rtl) -1f else 1f, 1f))
    }
  }
}

/**
 * `BreadcrumbItem(title)`: one step of the trail, a title or a view. `link` opens its address, `onPress` runs in place of it; `active`
 * is the current page; `disabled` takes the press away (half its ink); `icon` and `prefix` lead the title; `size` is its own rung;
 * `hoverMenu` the rows a long press opens.
 */
@Composable @androidx.compose.ui.UiComposable
fun BreadcrumbItem(
  title: @Composable () -> Unit,
  link: String? = null,
  onPress: (() -> Unit)? = null,
  active: Boolean = false,
  disabled: Boolean = false,
  icon: IconData? = null,
  prefix: (@Composable () -> Unit)? = null,
  size: ControlSize? = null,
  hoverMenu: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  words: String = "",
) {
  val scope = LocalBreadcrumb.current
  val geometry = breadcrumbGeometry(size ?: scope?.size)
  val uri = LocalUriHandler.current
  val action: (() -> Unit)? = when {
    active -> null
    onPress != null -> onPress
    link != null -> { { runCatching { uri.openUri(link) } } }
    else -> null
  }
  LocalBreadcrumbPass.current
  scope?.crumbs?.crumbs?.add(Crumb(words, { if (!disabled) action?.invoke() }, !disabled && action != null))
  BreadcrumbSeparator(scope?.separator)
  val ink = if (active || action != null) Colors.foreground else Colors.muted
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  val control: @Composable (Modifier) -> Unit = { slot ->
    Row(
      slot
        .heightIn(min = geometry.height)
        .clip(RoundedCornerShape(6.dp))
        .background(if (action != null && !disabled && pressed) Colors.mutedFill else Color.Transparent)
        .then(
          if (action != null) {
            Modifier.clickable(interactionSource = source, indication = null, enabled = !disabled, role = Role.Button) { action() }
          } else Modifier,
        )
        .then(if (active) Modifier.semantics { stateDescription = "current page" } else Modifier)
        .then(if (action != null && disabled) Modifier.alpha(0.5f) else Modifier)
        .padding(horizontal = 4.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      if (prefix != null) prefix()
      if (icon != null) Icon(icon, foreground = ink, modifier = Modifier.size(geometry.icon))
      CompositionLocalProvider(LocalForeground provides ink, LocalBreadcrumbType provides geometry.type) { title() }
    }
  }
  if (hoverMenu != null) {
    ContextMenu({ control(Modifier) }, hoverMenu, modifier = modifier.layoutId(BreadcrumbSlot.item))
  } else {
    control(modifier.layoutId(BreadcrumbSlot.item))
  }
}

/** The title type of the item being drawn, for a string title. */
private val LocalBreadcrumbType = staticCompositionLocalOf { Font.bodyRegular }

@Composable @androidx.compose.ui.UiComposable
fun BreadcrumbItem(
  title: String,
  link: String? = null,
  onPress: (() -> Unit)? = null,
  active: Boolean = false,
  disabled: Boolean = false,
  icon: IconData? = null,
  prefix: (@Composable () -> Unit)? = null,
  size: ControlSize? = null,
  hoverMenu: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
) = BreadcrumbItem(
  {
    BasicText(
      title,
      style = rampStyle(LocalBreadcrumbType.current, LocalForeground.current ?: Colors.foreground),
      maxLines = 1,
      overflow = TextOverflow.Ellipsis,
    )
  },
  link, onPress, active, disabled, icon, prefix, size, hoverMenu, modifier, words = title,
)
