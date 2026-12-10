// BloomUI's `Deck` on Android (ADR 0009), as the DOM's `deck.ts` draws it: the few nodes the `.bloom` module cannot say with layout alone.
//
// - `DeckRow`: the panels side by side, each `gap` from the window's edge and from the next; wider than the window, the row scrolls across.
//   `.revealPanel(id, key)` scrolls that panel into view once per key.
// - `DeckPanel`: a column of the row at `.panelWidth(w)` within `.resizeRange`; `.panelGrow()` takes its share of the room left, up to the widest.
// - `DeckPart`: one card of a column (the shared card, clipped, no shadow), sharing the column by `.partWeight(n)`.
// - `DeckSeparator`, `DeckPartSeparator`: the strip 20 across the gap after a panel, or between the two cards of one: a drag resizes, and its
//   result is handed back (`onResize(width)`, `onResizePair(before, after)`).
// - `DeckHandle`: the grip that moves a panel: a drag lands it in the slot nearest where it is let go, and assistive technology's actions move it one
//   place or to an end (the DOM's arrow keys, Home and End); `.onMove(index)` receives the place.
// - `DeckAdd`: the slot at the row's end edge (the app's "add a panel"), out of the flow, shown while it is hovered or focused.
//
// Nothing is measured except while a gesture runs: the row's layout places what the state says, and a gesture's result is handed back for the state.
package so.oxy.bloom.ui

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.ParentDataModifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

/** What a child of the row is, for the row's layout: a panel (its id, width and range, whether it grows), a separator or the add slot. */
private class DeckItem(
  val kind: Kind,
  val id: String? = null,
  val width: Dp = 390.dp,
  val low: Dp = 0.dp,
  val high: Dp = Dp.Infinity,
  val grow: Boolean = false,
  val key: Any? = null,
) : ParentDataModifier {
  enum class Kind { panel, separator, add }
  override fun Density.modifyParentData(parentData: Any?): Any = this@DeckItem
}

/** The row's order and sizes as its last layout placed them: what a gesture reads when it ends. */
internal class DeckRowState(val scroll: ScrollState) {
  /** The panels a grip can move, in order (a fixed one, `.panelGrow(false)`, is never moved), and every panel's laid-out width and start. */
  var movable: List<String> = emptyList()
  val widths = HashMap<String, Float>()
  val starts = HashMap<String, Int>()
  /** The panel before each separator (by the separator's key). */
  val before = HashMap<Any, String>()
  var gapPx = 0f
}

internal val LocalDeckRow = staticCompositionLocalOf<DeckRowState?> { null }

/** One panel's cards: their laid-out heights by order, for the separator between two. */
internal class DeckPanelParts {
  val heights = HashMap<Any, Float>()
  val order = ArrayList<Any>()
}

internal val LocalDeckPanelParts = staticCompositionLocalOf<DeckPanelParts?> { null }
internal val LocalDeckPanelId = staticCompositionLocalOf<String?> { null }

/** The room between the panels and from the window's edge, and the cards' corner (`.deckGap`, `.deckRadius`: `--bl-panel-gap`, `--bl-panel-radius`). */
internal val LocalDeckGap = staticCompositionLocalOf { 8.dp }
internal val LocalDeckRadius = staticCompositionLocalOf { 28.dp }

@Composable
fun DeckRow(
  modifier: Modifier = Modifier,
  deckGap: Double = 8.0,
  deckRadius: Double = 28.0,
  revealPanel: Pair<String?, String?>? = null,
  content: @Composable () -> Unit,
) {
  val gap = deckGap.dp
  val scroll = rememberScrollState()
  val state = remember(scroll) { DeckRowState(scroll) }
  // `.revealPanel(id, key)`: once per key, the panel is scrolled into view.
  val reveal = revealPanel
  LaunchedEffect(reveal?.first, reveal?.second) {
    val id = reveal?.first ?: return@LaunchedEffect
    if (reveal.second == null) return@LaunchedEffect
    repeat(3) {
      val start = state.starts[id]
      val width = state.widths[id]
      if (start != null && width != null) {
        val viewport = scroll.viewportSize
        val end = start + width.roundToInt()
        val target = when {
          start < scroll.value -> start
          end > scroll.value + viewport -> end - viewport
          else -> return@LaunchedEffect
        }
        scroll.animateScrollTo(target.coerceIn(0, scroll.maxValue))
        return@LaunchedEffect
      }
      androidx.compose.runtime.withFrameNanos { }
    }
  }
  CompositionLocalProvider(LocalDeckRow provides state, LocalDeckGap provides gap, LocalDeckRadius provides deckRadius.dp) {
    BoxWithConstraints(modifier.fillMaxHeight()) {
      val viewport = constraints.maxWidth
      Layout(content, Modifier.fillMaxHeight().horizontalScroll(scroll)) { measurables, constraints ->
        val gapPx = gap.toPx()
        state.gapPx = gapPx
        val items = measurables.map { it.parentData as? DeckItem }
        val height = constraints.maxHeight
        val panelHeight = (height - 2 * gapPx).roundToInt().coerceAtLeast(0)
        // Each panel at its width within its range; the room the window leaves is shared by the panels that grow, each up to its widest.
        val widths = FloatArray(items.size) { i ->
          val item = items[i]
          if (item?.kind == DeckItem.Kind.panel) item.width.toPx().coerceIn(item.low.toPx(), item.high.toPx()) else 0f
        }
        val panels = items.indices.filter { items[it]?.kind == DeckItem.Kind.panel }
        val used = widths.sum() + gapPx * (panels.size)
        var left = viewport - used
        val growing = panels.filter { items[it]!!.grow }.toMutableList()
        while (left > 0.5f && growing.isNotEmpty()) {
          val share = left / growing.size
          val capped = growing.filter { widths[it] + share > items[it]!!.high.toPx() }
          if (capped.isEmpty()) {
            for (i in growing) widths[i] += share
            left = 0f
          } else {
            for (i in capped) {
              left -= items[i]!!.high.toPx() - widths[i]
              widths[i] = items[i]!!.high.toPx()
              growing.remove(i)
            }
          }
        }
        val placeables = measurables.mapIndexed { i, m ->
          when (items[i]?.kind) {
            DeckItem.Kind.panel -> m.measure(Constraints.fixed(widths[i].roundToInt(), panelHeight))
            DeckItem.Kind.separator -> m.measure(Constraints.fixed(20.dp.roundToPx(), panelHeight))
            else -> m.measure(Constraints(maxHeight = height))
          }
        }
        // Each panel `gap` after the one before (the first at the window's edge), the row's end padding closing the last.
        val xs = IntArray(items.size)
        var x = 0f
        var first = true
        var lastPanel: String? = null
        state.widths.clear()
        state.starts.clear()
        state.before.clear()
        val movable = ArrayList<String>()
        for (i in items.indices) {
          val item = items[i]
          when (item?.kind) {
            DeckItem.Kind.panel -> {
              if (!first) x += gapPx
              first = false
              xs[i] = x.roundToInt()
              item.id?.let { id ->
                state.widths[id] = widths[i]
                state.starts[id] = xs[i]
                lastPanel = id
                if (item.grow) movable.add(id)
              }
              x += widths[i]
            }
            DeckItem.Kind.separator -> {
              xs[i] = (x + gapPx / 2 - 10.dp.toPx()).roundToInt()
              val key = item.key
              if (key != null && lastPanel != null) state.before[key] = lastPanel!!
            }
            else -> xs[i] = 0
          }
        }
        state.movable = movable
        val width = maxOf(viewport.toFloat(), x + gapPx).roundToInt()
        layout(width, height) {
          for (i in placeables.indices) {
            val item = items[i]
            when (item?.kind) {
              DeckItem.Kind.panel, DeckItem.Kind.separator -> placeables[i].place(xs[i], gapPx.roundToInt())
              // The add slot sits at the row's end edge, out of the flow.
              DeckItem.Kind.add -> placeables[i].place(width - placeables[i].width, gapPx.roundToInt())
              null -> placeables[i].place(0, 0)
            }
          }
        }
      }
    }
  }
}

@Composable
fun DeckPanel(
  modifier: Modifier = Modifier,
  panelId: String? = null,
  panelWidth: Double = 390.0,
  resizeMin: Double = 0.0,
  resizeMax: Double = Double.POSITIVE_INFINITY,
  panelGrow: Boolean = false,
  deckActive: Boolean = false,
  deckAppearance: String? = null,
  content: @Composable ColumnScope.() -> Unit,
) {
  val parts = remember { DeckPanelParts() }
  parts.order.clear()
  val item = DeckItem(
    DeckItem.Kind.panel, panelId, panelWidth.dp, resizeMin.dp,
    if (resizeMax.isInfinite()) Dp.Infinity else resizeMax.dp, panelGrow,
  )
  CompositionLocalProvider(
    LocalDeckPanelParts provides parts,
    LocalDeckPanelId provides panelId,
    LocalDeckPlain provides (deckAppearance == "plain"),
  ) {
    Column(modifier.then(item).fillMaxHeight()) { content() }
  }
}

/** `.deckAppearance(.plain)`: the cards' fill is off. */
internal val LocalDeckPlain = staticCompositionLocalOf { false }

@Composable
fun ColumnScope.DeckPart(
  modifier: Modifier = Modifier,
  panelId: String? = null,
  partWeight: Double = 1.0,
  partTransient: Boolean = false,
  content: @Composable () -> Unit,
) {
  val parts = LocalDeckPanelParts.current
  val key = remember { Any() }
  parts?.order?.add(key)
  Card(
    style = if (LocalDeckPlain.current) CardStyle.plain else CardStyle.solid,
    radius = LocalDeckRadius.current,
    elevation = CardElevation.none,
    clipped = true,
    modifier = modifier
      .weight(maxOf(0.01, partWeight).toFloat())
      .heightIn(min = if (partTransient) 128.dp else 224.dp)
      .fillMaxWidth()
      .onSizeChanged { parts?.heights?.set(key, it.height.toFloat()) },
    content = content,
  )
}

/** The grip a separator shows: 15 by 25 across (25 by 15 for a card's), radius 4, a hairline. */
@Composable
private fun SeparatorGrip(vertical: Boolean, shown: Boolean) {
  Box(
    Modifier.size(if (vertical) 15.dp else 25.dp, if (vertical) 25.dp else 15.dp).alpha(if (shown) 1f else 0f)
      .background(Colors.background, RoundedCornerShape(4.dp))
      .border(Dp.Hairline, Colors.border, RoundedCornerShape(4.dp)),
  )
}

@Composable
fun DeckSeparator(
  modifier: Modifier = Modifier,
  resizeMin: Double = 0.0,
  resizeMax: Double = Double.POSITIVE_INFINITY,
  onResize: ((Double) -> Unit)? = null,
) {
  val row = LocalDeckRow.current
  val key = remember { Any() }
  val commit by rememberUpdatedState(onResize)
  val interaction = remember { MutableInteractionSource() }
  val hovered by interaction.collectIsHoveredAsState()
  val focused by interaction.collectIsFocusedAsState()
  val density = androidx.compose.ui.platform.LocalDensity.current.density
  Box(
    modifier.then(DeckItem(DeckItem.Kind.separator, key = key))
      .hoverable(interaction).focusable(interactionSource = interaction)
      .pointerInput(row) {
        var start = 0f
        var dx = 0f
        detectHorizontalDragGestures(
          onDragStart = {
            start = row?.before?.get(key)?.let { row.widths[it] } ?: 0f
            dx = 0f
          },
          onDragEnd = {
            val width = ((start + dx) / density).toDouble().coerceIn(resizeMin, resizeMax)
            commit?.invoke(width)
          },
        ) { change, amount ->
          change.consume()
          dx += amount
        }
      },
    contentAlignment = Alignment.Center,
  ) { SeparatorGrip(vertical = true, shown = hovered || focused) }
}

@Composable
fun DeckPartSeparator(
  modifier: Modifier = Modifier,
  onResizePair: ((Double, Double) -> Unit)? = null,
) {
  val parts = LocalDeckPanelParts.current
  // The card before it is the last one composed before it; the one after, the next.
  val index = parts?.order?.size ?: 0
  val commit by rememberUpdatedState(onResizePair)
  val interaction = remember { MutableInteractionSource() }
  val hovered by interaction.collectIsHoveredAsState()
  val density = androidx.compose.ui.platform.LocalDensity.current.density
  Box(
    modifier.fillMaxWidth().size(width = Dp.Unspecified, height = LocalDeckGap.current).hoverable(interaction)
      .pointerInput(parts) {
        var a = 0f
        var b = 0f
        var dy = 0f
        detectVerticalDragGestures(
          onDragStart = {
            val order = parts?.order.orEmpty()
            a = order.getOrNull(index - 1)?.let { parts?.heights?.get(it) } ?: 0f
            b = order.getOrNull(index)?.let { parts?.heights?.get(it) } ?: 0f
            dy = 0f
          },
          onDragEnd = {
            val total = a + b
            val first = (a + dy).coerceIn(0f, total)
            commit?.invoke((first / density).toDouble(), ((total - first) / density).toDouble())
          },
        ) { change, amount ->
          change.consume()
          dy += amount
        }
      },
    contentAlignment = Alignment.Center,
  ) { SeparatorGrip(vertical = false, shown = hovered) }
}

@Composable
fun DeckHandle(
  modifier: Modifier = Modifier,
  panelId: String? = null,
  label: String? = null,
  onMove: ((Long) -> Unit)? = null,
) {
  val row = LocalDeckRow.current
  val id = panelId ?: LocalDeckPanelId.current
  val move by rememberUpdatedState(onMove)
  fun place(): Pair<Int, Int>? {
    val order = row?.movable ?: return null
    val from = order.indexOf(id)
    return if (from < 0) null else from to order.size
  }
  fun to(index: Int) {
    val (from, count) = place() ?: return
    val next = index.coerceIn(0, count - 1)
    if (next != from) move?.invoke(next.toLong())
  }
  val name = label ?: ""
  Box(
    modifier.size(32.dp)
      .semantics {
        if (name.isNotEmpty()) contentDescription = name
        customActions = listOf(
          CustomAccessibilityAction("Move left") { place()?.let { to(it.first - 1) }; true },
          CustomAccessibilityAction("Move right") { place()?.let { to(it.first + 1) }; true },
          CustomAccessibilityAction("Move to start") { to(0); true },
          CustomAccessibilityAction("Move to end") { place()?.let { to(it.second - 1) }; true },
        )
      }
      .pointerInput(row, id) {
        var dx = 0f
        detectHorizontalDragGestures(
          onDragStart = { dx = 0f },
          onDragEnd = {
            // Let go, the panel lands in the slot nearest where its centre was carried.
            val (from, _) = place() ?: return@detectHorizontalDragGestures
            val order = row?.movable ?: return@detectHorizontalDragGestures
            val centre = (row.starts[id] ?: 0) + (row.widths[id] ?: 0f) / 2 + dx
            var nearest = from
            var best = Float.MAX_VALUE
            order.forEachIndexed { i, other ->
              val c = (row.starts[other] ?: 0) + (row.widths[other] ?: 0f) / 2
              val d = kotlin.math.abs(c - centre)
              if (d < best) { best = d; nearest = i }
            }
            to(nearest)
          },
        ) { change, amount ->
          change.consume()
          dx += amount
        }
      },
    contentAlignment = Alignment.Center,
  ) { Icon(DeckGrip, size = IconSize._18, foreground = Colors.muted) }
}

/** The grip's six dots, the DOM's own (`deck.ts`'s `DeckHandle`), in a 24 box. */
private val DeckGrip = IconData(
  listOf("M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-2 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10-14a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-2 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm2 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z"),
  24f, 24f, null,
)

@Composable
fun DeckAdd(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val interaction = remember { MutableInteractionSource() }
  val hovered by interaction.collectIsHoveredAsState()
  val focused by interaction.collectIsFocusedAsState()
  // The strip it sits in, 64 wide and 96 high; its child shows while the pointer or the focus is on it.
  Box(
    modifier.then(DeckItem(DeckItem.Kind.add)).size(64.dp, 96.dp).hoverable(interaction).focusable(interactionSource = interaction),
    contentAlignment = Alignment.Center,
  ) { Box(Modifier.alpha(if (hovered || focused) 1f else 0f)) { content() } }
}
