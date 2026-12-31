package so.oxy.bloom.ui

import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.HorizontalAlignmentLine
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measured
import androidx.compose.ui.layout.ParentDataModifier
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp

/**
 * A child's place in a [FlexRow]: `.grow()` is a weight (the room left, as Compose's `Row` gives
 * it), `.shrink(…)` a flex-shrink factor (React Native's: `.first` 10, `.normal` 1), `.align` its
 * own cross alignment.
 */
internal class FlexItem(
  var weight: Float = 0f,
  var fill: Boolean = true,
  /** Unspecified and zero both keep a row item rigid. Only explicit zero opts out of a column's height limit. */
  var shrink: Float = Float.NaN,
  var align: Alignment.Vertical? = null,
  var alignX: Alignment.Horizontal? = null,
  /** `.alignSelf(.stretch)` in a row: as tall as the row (Yoga's `alignSelf: 'stretch'`). */
  var stretch: Boolean = false,
  /** An upright `Divider`'s line: as tall as the row, as `.stretch` makes it there, and its own width in a column. */
  var rowStretch: Boolean = false,
  /** What a container knows its child by (a tab's value). */
  var tag: Any? = null,
  /** `.position(…)`: pinned to the parent's edges, out of its flow ([bloomPosition]). */
  var pinned: Pinned? = null,
  /** A stack-sized overlay may also carry grid, grow or alignment data. */
  var fillsStack: Boolean = false,
) {
  /** Where React Native's pixel grid puts it (`Grid.kt`). */
  val grid = GridState()
}

private class FlexData(private val update: FlexItem.() -> Unit) : ParentDataModifier {
  override fun Density.modifyParentData(parentData: Any?): Any = ((parentData as? FlexItem) ?: FlexItem()).apply(update)
}

/** A slot has no lexical RowScope, but a stack can still measure its
 * children. Both axes consume the same FlexItem parent data. */
fun Modifier.bloomGrow(weight: Float = 1f): Modifier = then(FlexData { this.weight = weight; fill = true })

/** An upright `Divider` in a row: as tall as the row's other children (the DOM's `align-self: stretch`), never as wide as a column. */
internal fun Modifier.bloomRowStretch(): Modifier = then(FlexData { rowStretch = true })

/** Menu anchors hug the leading edge in a column. In a row they follow the
 * row's vertical alignment, including a composer with an attachment preview. */
internal fun Modifier.menuTriggerAlignment(): Modifier = then(FlexData { alignX = Alignment.Start })

/** The scope a Bloom `HStack`'s content is in: Compose's `RowScope`, over a [FlexRow]. */
object FlexRowScope : RowScope {
  override fun Modifier.weight(weight: Float, fill: Boolean): Modifier {
    require(weight > 0f) { "invalid weight $weight; must be greater than zero" }
    return this.then(FlexData { this.weight = weight; this.fill = fill })
  }

  override fun Modifier.align(alignment: Alignment.Vertical): Modifier = this.then(FlexData { align = alignment })

  // Baselines are not a flex row's: a child aligned by one keeps the row's alignment.
  override fun Modifier.alignByBaseline(): Modifier = this

  override fun Modifier.alignBy(alignmentLine: HorizontalAlignmentLine): Modifier = this

  override fun Modifier.alignBy(alignmentLineBlock: (Measured) -> Int): Modifier = this
}

/** `.alignSelf(…)`'s values: the child's own cross alignment in its stack (React Native's `alignSelf`). */
enum class SelfAlign { start, center, end, stretch, baseline }

/**
 * `.alignSelf(…)`: the child's own cross alignment, over its stack's. In a row, `.stretch` makes
 * it as tall as the row (the row's other children decide its height); in a column, as wide as the
 * column ([FlexColumn]). `.start`, `.center` and `.end` place it across.
 */
fun Modifier.bloomAlignSelf(value: SelfAlign): Modifier = this.then(
  FlexData {
    when (value) {
      SelfAlign.stretch -> stretch = true
      SelfAlign.start -> { align = Alignment.Top; alignX = Alignment.Start }
      SelfAlign.center -> { align = Alignment.CenterVertically; alignX = Alignment.CenterHorizontally }
      SelfAlign.end -> { align = Alignment.Bottom; alignX = Alignment.End }
      SelfAlign.baseline -> {}
    }
  }
)

/** In a [FlexRow]: gives way when the row is too narrow, by `factor` times its width (flex-shrink). */
fun Modifier.flexShrink(factor: Float): Modifier = this.then(FlexData { shrink = factor })

/**
 * A child's unrounded length on the grid: what its grid root reported, while it is its measured length to within a pixel (the carry is
 * sub-pixel); else its measured length. A child whose box has room its grid root does not see (a `.safeAreaPadding()` outside it, a
 * frame wider than its content) is placed by the box: the next child starts where it ends, never over it.
 */
internal fun gridLength(unrounded: Float?, measured: Int): Float =
  unrounded?.takeIf { !it.isNaN() && kotlin.math.abs(it - measured) < 1f } ?: measured.toFloat()

/**
 * A Bloom stack's row, laid out as React Native's flexbox lays out an `HStack`: the children
 * marked neither `.grow()` nor `.shrink(…)` take their width first, in order, and never give way
 * (a name line's time, its badge); when the row is too narrow for the rest, the shrinking children
 * give way by their factor times their width (the handle, `.first`, before the name), each down
 * to nothing and its text ellipsized; the growing children then share the room left by weight.
 * A row with neither is laid out as Compose's `Row` lays it out.
 */
@Composable @androidx.compose.ui.UiComposable
fun FlexRow(
  spacing: Dp,
  across: Alignment.Vertical,
  modifier: Modifier = Modifier,
  justify: Justify = Justify.start,
  // `HStack(alignment: .stretch)`: every child as tall as the row, but one that aligns itself (`.alignSelf(.center)`).
  stretch: Boolean = false,
  content: @Composable RowScope.() -> Unit,
) {
  val ref = remember { GridRef() }
  Layout(content = { FlexRowScope.content() }, modifier = modifier.gridRoot(ref)) { all, constraints ->
    // A pinned child (`.position`) is out of the flow: laid out over the row once it has its size.
    val pins = all.filter { it.isPinned }
    val measurables = if (pins.isEmpty()) all else all.filter { !it.isPinned }
    val gap = spacing.roundToPx()
    val own = ref.state
    val cx0 = own.cx
    val cy0 = own.cy
    val ax0 = own.ax
    val ay0 = own.ay
    // Each child starts on the grid where its unrounded start rounds to: its carry is set
    // before it is measured, from the unrounded widths before it.
    val gapU = spacing.toPx()
    var accX = 0f
    val unroundedW = FloatArray(measurables.size)
    val unroundedH = FloatArray(measurables.size)
    val measureNow = { i: Int, c: Constraints ->
      val m = measurables[i]
      val g = (m.parentData as? FlexItem)?.grid
      g?.reset(cx0, cy0, ax0, ay0)
      val p = m.measure(c)
      unroundedW[i] = gridLength(g?.uw, p.width)
      unroundedH[i] = gridLength(g?.uh, p.height)
      p
    }
    // A stretched child (`.alignSelf(.stretch)`) is measured last, at the row's height (a
    // measurable is measured once a pass): until then it holds a width, its intrinsic width
    // within the room it is given.
    val pendingW = IntArray(measurables.size) { -1 }
    val stretched = measurables.map {
      val item = it.parentData as? FlexItem
      item?.stretch == true || item?.rowStretch == true || (stretch && item?.align == null)
    }
    val measureAt = { i: Int, c: Constraints ->
      if (stretched[i]) {
        val w = if (c.minWidth == c.maxWidth) c.maxWidth else measurables[i].maxIntrinsicWidth(Constraints.Infinity).coerceIn(c.minWidth, c.maxWidth)
        pendingW[i] = w
        null
      } else measureNow(i, c)
    }
    val n = measurables.size
    val items = measurables.map { (it.parentData as? FlexItem) ?: FlexItem() }
    val bounded = constraints.hasBoundedWidth
    val max = if (bounded) constraints.maxWidth else Int.MAX_VALUE
    // Unbounded (a horizontal scroll): each child at its own width.
    val child = { w: Int -> Constraints(0, if (bounded) w else Constraints.Infinity, 0, constraints.maxHeight) }
    val placeables = arrayOfNulls<Placeable>(n)
    var used = if (n > 1) gap * (n - 1) else 0
    // The rigid children: their own width, in order, from the room there is.
    for (i in 0 until n) {
      if (items[i].weight > 0f || items[i].shrink > 0f) continue
      val p = measureAt(i, child((max - used).coerceAtLeast(0)))
      placeables[i] = p
      used += p?.width ?: pendingW[i]
    }
    // The shrinking children: their width, less their share of what does not fit.
    val shrinking = (0 until n).filter { items[it].weight == 0f && items[it].shrink > 0f }
    if (shrinking.isNotEmpty()) {
      val base = IntArray(n)
      for (i in shrinking) base[i] = measurables[i].maxIntrinsicWidth(constraints.maxHeight)
      val target = base.copyOf()
      if (bounded) {
        var over = used + shrinking.sumOf { base[it] } - max
        val open = shrinking.toMutableList()
        // Each pass takes what does not fit from the open children by factor × width; a child
        // taken down to nothing leaves the rest to the others.
        while (over > 0 && open.isNotEmpty()) {
          val total = open.sumOf { (items[it].shrink * base[it]).toDouble() }
          if (total <= 0.0) break
          var taken = 0
          val closed = ArrayList<Int>()
          for (i in open) {
            val cut = Math.ceil(over * (items[i].shrink * base[i]) / total).toInt().coerceAtMost(target[i])
            target[i] -= cut
            taken += cut
            if (target[i] == 0) closed.add(i)
          }
          over -= taken
          if (taken == 0) break
          open.removeAll(closed)
        }
      }
      for (i in shrinking) {
        val p = measureAt(i, child(target[i].coerceAtLeast(0)))
        placeables[i] = p
        used += p?.width ?: pendingW[i]
      }
    }
    // The growing children: the room left, by weight.
    val weights = (0 until n).filter { items[it].weight > 0f }
    // A filling child's unrounded width is its share of the room, not its content's: a stack
    // reports its content's width to the grid, and the children after it start where it ends
    // (`.flex("1")` on a text column ahead of a chevron, as Yoga's flex-grow box is).
    val grownU = FloatArray(n) { Float.NaN }
    if (weights.isNotEmpty()) {
      val room = if (bounded) (max - used).coerceAtLeast(0) else 0
      val sum = weights.sumOf { items[it].weight.toDouble() }
      val rigidU = (0 until n).filter { items[it].weight == 0f }
        .sumOf { (if (placeables[it] == null) pendingW[it].toFloat() else unroundedW[it]).toDouble() }
      val roomU = if (bounded) (max - gapU * (n - 1) - rigidU.toFloat()).coerceAtLeast(0f) else 0f
      var left = room
      weights.forEachIndexed { k, i ->
        val share = if (k == weights.lastIndex) left else (room * items[i].weight / sum).toInt()
        left -= share
        if (items[i].fill && bounded) grownU[i] = (roomU * items[i].weight / sum).toFloat()
        val c = if (items[i].fill) Constraints(share, share, 0, constraints.maxHeight) else child(share)
        val p = measureAt(i, c)
        placeables[i] = p
        used += p?.width ?: pendingW[i]
      }
    }
    // The stretched children, at the height the others give the row (their own least height
    // when every child stretches).
    if (stretched.any { it }) {
      val others = (0 until n).filter { !stretched[it] }
      val tall = maxOf(
        others.maxOfOrNull { placeables[it]?.height ?: 0 } ?: 0,
        others.maxOfOrNull { gridRound(cy0 + unroundedH[it]).toInt() } ?: 0,
        if (others.isEmpty()) (0 until n).maxOf { measurables[it].minIntrinsicHeight(pendingW[it]) } else 0,
      ).coerceIn(constraints.minHeight, constraints.maxHeight)
      for (i in 0 until n) {
        if (!stretched[i]) continue
        placeables[i] = measureNow(i, Constraints.fixed(pendingW[i].coerceAtLeast(0), tall))
      }
    }
    for (i in 0 until n) if (!grownU[i].isNaN()) unroundedW[i] = grownU[i]
    // On the grid: each child at its unrounded start rounded; the row as wide as its unrounded
    // end rounds to (or its room), as tall as its tallest child's.
    val xs = IntArray(n)
    for (i in 0 until n) {
      if (placeables[i] == null) continue
      xs[i] = gridRound(cx0 + accX).toInt()
      accX += unroundedW[i] + gapU
    }
    val contentW = if (n > 0) accX - gapU else 0f
    val contentH = (0 until n).maxOfOrNull { unroundedH[it] } ?: 0f
    val lastEnd = (0 until n).filter { placeables[it] != null }.maxOfOrNull { xs[it] + placeables[it]!!.width } ?: 0
    // `.justify(…)` other than `start`: the row takes the room it has (React Native's row, stretched
    // across its column) and spreads what is left over it, on top of the spacing. Unbounded (in a
    // row that scrolls), it spreads over its least width (`.frame(minWidth:)`) when that is wider
    // than its content, as a column does over its least height.
    val contentEnd = maxOf(lastEnd, gridRound(cx0 + contentW).toInt(), used.coerceAtMost(max))
    var width = contentEnd.coerceIn(constraints.minWidth, max)
    val spreads = justify != Justify.start && (bounded || width > contentEnd)
    if (spreads) {
      if (bounded) width = max
      val placed = (0 until n).filter { placeables[it] != null }
      val (lead, extra) = justifySpread(justify, width - (cx0 + contentW), placed.size)
      placed.forEachIndexed { k, i -> xs[i] = gridRound(cx0 + lead + extra * k + (xs[i] - gridRound(cx0))).toInt() }
    }
    val height = maxOf(
      (placeables.maxOfOrNull { it?.height ?: 0 } ?: 0),
      gridRound(cy0 + contentH).toInt(),
    ).coerceIn(constraints.minHeight, constraints.maxHeight)
    own.uw = contentW
    own.uh = contentH
    val pinned = measurePinned(pins, width, height, staticY = { h ->
      when (across) {
        Alignment.Top -> 0
        Alignment.Bottom -> height - h
        else -> (height - h) / 2
      }
    })
    layout(width, height) {
      fun placeFlow(i: Int) {
        val p = placeables[i] ?: return
        val align = items[i].align ?: across
        val y = when (align) {
          Alignment.Top -> 0
          Alignment.Bottom -> height - p.height
          // Centered on the unrounded box, then rounded.
          else -> (gridRound(cy0 + (maxOf(contentH, height.toFloat()) - unroundedH[i]) / 2f) - gridRound(cy0)).toInt()
        }
        p.placeRelative(xs[i], y)
      }
      // In the order written: a pinned child is drawn over the children before it.
      if (pins.isEmpty()) {
        for (i in 0 until n) placeFlow(i)
      } else {
        var flow = 0
        var pin = 0
        for (m in all) if (m.isPinned) pinned[pin++].let { (p, at) -> p.place(at) } else placeFlow(flow++)
      }
    }
  }
}
