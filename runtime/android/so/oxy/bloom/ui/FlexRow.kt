package so.oxy.bloom.ui

import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.HorizontalAlignmentLine
import androidx.compose.ui.layout.IntrinsicMeasurable
import androidx.compose.ui.layout.IntrinsicMeasureScope
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.Measured
import androidx.compose.ui.layout.ParentDataModifier
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.node.LayoutModifierNode
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.ParentDataModifierNode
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
  /**
   * The axis of the Bloom stack laying the view out ([FlexRow], [FlexColumn], [FlexWrapRow] write it before they measure it), or
   * null outside one: what a `.basis(…)` written where no stack scope is ([bloomBasis], a helper's root) sizes.
   */
  var axis: Axis? = null,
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

/**
 * `.basis(length)` where the emitter has no stack scope (the root of a view a helper function returns, a slot): the view's length
 * along the axis of the stack that lays it out ([FlexItem.axis]), its width in a row and its height in a column, as a lexical
 * `.basis` is a frame on that side (CSS's `flex-basis`); outside a stack, nothing. A weight still shares the room left: the stack
 * gives a growing child its share whatever its basis.
 */
fun Modifier.bloomBasis(length: Any?): Modifier = then(
  BasisElement(
    so.oxy.bloom.ui.length(length) ?: Dp.Unspecified,
    (length as? LengthFraction)?.fraction ?: Float.NaN,
  ),
)

private data class BasisElement(val length: Dp, val fraction: Float) : ModifierNodeElement<BasisNode>() {
  override fun create() = BasisNode(length, fraction)

  override fun update(node: BasisNode) {
    node.length = length
    node.fraction = fraction
  }
}

private class BasisNode(var length: Dp, var fraction: Float) : Modifier.Node(), ParentDataModifierNode, LayoutModifierNode {
  var item: FlexItem? = null

  override fun Density.modifyParentData(parentData: Any?): Any? {
    // Another layout's parent data is kept, as the grid's nodes keep it: the view is then in no Bloom stack.
    if (parentData != null && parentData !is FlexItem) {
      item = null
      return parentData
    }
    return ((parentData as? FlexItem) ?: FlexItem()).also { item = it }
  }

  /** The basis in pixels out of `room` (the parent's bound on that side), or null when it sets none. */
  private fun Density.basis(room: Int): Int? = when {
    !fraction.isNaN() -> if (room == Constraints.Infinity) null else (room * fraction).toInt()
    length == Dp.Infinity -> if (room == Constraints.Infinity) null else room
    length == Dp.Unspecified -> null
    else -> length.roundToPx().coerceAtLeast(0)
  }

  override fun MeasureScope.measure(measurable: Measurable, constraints: Constraints): MeasureResult {
    val c = when (item?.axis) {
      Axis.horizontal -> basis(constraints.maxWidth)?.let { constraints.copy(minWidth = it.coerceIn(constraints.minWidth, constraints.maxWidth), maxWidth = it.coerceIn(constraints.minWidth, constraints.maxWidth)) }
      Axis.vertical -> basis(constraints.maxHeight)?.let { constraints.copy(minHeight = it.coerceIn(constraints.minHeight, constraints.maxHeight), maxHeight = it.coerceIn(constraints.minHeight, constraints.maxHeight)) }
      null -> null
    } ?: constraints
    val p = measurable.measure(c)
    return layout(p.width, p.height) { p.place(0, 0) }
  }

  // Asked its length on its axis (a shrinking child's base, a parent's intrinsic query), the basis answers when it is points.
  private fun Density.fixed(on: Axis): Int? =
    if (item?.axis == on && fraction.isNaN() && length != Dp.Infinity && length != Dp.Unspecified) length.roundToPx().coerceAtLeast(0) else null

  override fun IntrinsicMeasureScope.minIntrinsicWidth(measurable: IntrinsicMeasurable, height: Int): Int =
    fixed(Axis.horizontal) ?: measurable.minIntrinsicWidth(height)

  override fun IntrinsicMeasureScope.maxIntrinsicWidth(measurable: IntrinsicMeasurable, height: Int): Int =
    fixed(Axis.horizontal) ?: measurable.maxIntrinsicWidth(height)

  override fun IntrinsicMeasureScope.minIntrinsicHeight(measurable: IntrinsicMeasurable, width: Int): Int =
    fixed(Axis.vertical) ?: measurable.minIntrinsicHeight(width)

  override fun IntrinsicMeasureScope.maxIntrinsicHeight(measurable: IntrinsicMeasurable, width: Int): Int =
    fixed(Axis.vertical) ?: measurable.maxIntrinsicHeight(width)
}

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
    for (item in items) item.axis = Axis.horizontal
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

/**
 * A wrapping Bloom row (`HStack { … }.wrap()`), laid out as CSS's and React Native's `flexWrap: 'wrap'` lays it out, reading the
 * children's [FlexItem] as [FlexRow] does, so a weight works wherever it was written (in the stack's scope, or on the root of a view
 * a helper function returns, `bloomGrow`). Each child takes its own width (a growing one its least, as Compose's `FlowRow` breaks
 * lines by it); a child that does not fit after the line's others starts the next line; on each line the growing children share
 * the room the others leave by weight, and `justify` spreads what is left (`WrapJustify`); the lines are `lineSpacing` apart, each as
 * tall as its tallest child, which it places at its own alignment or the row's.
 */
@Composable @androidx.compose.ui.UiComposable
fun FlexWrapRow(
  spacing: Dp,
  lineSpacing: Dp,
  across: Alignment.Vertical,
  modifier: Modifier = Modifier,
  justify: Justify = Justify.start,
  content: @Composable () -> Unit,
) {
  Layout(content = content, modifier = modifier, measurePolicy = remember(spacing, lineSpacing, across, justify) {
    FlexWrapRowPolicy(spacing, lineSpacing, across, justify)
  })
}

private class FlexWrapRowPolicy(
  val spacing: Dp,
  val lineSpacing: Dp,
  val across: Alignment.Vertical,
  val justify: Justify,
) : androidx.compose.ui.layout.MeasurePolicy {
  private fun item(m: IntrinsicMeasurable): FlexItem? = (m.parentData as? FlexItem)?.also { it.axis = Axis.horizontal }

  /** The lines of children `widths` make in `max`, each a range of indices. */
  private fun lines(widths: IntArray, gap: Int, max: Int): List<IntRange> {
    val out = ArrayList<IntRange>()
    var start = 0
    var used = 0
    for (i in widths.indices) {
      if (i > start && used + gap + widths[i] > max) {
        out.add(start until i)
        start = i
        used = 0
      }
      used += (if (i > start) gap else 0) + widths[i]
    }
    if (widths.isNotEmpty()) out.add(start until widths.size)
    return out
  }

  override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints): MeasureResult {
    val n = measurables.size
    val gap = spacing.roundToPx()
    val lineGap = lineSpacing.roundToPx()
    val items = measurables.map { item(it) }
    val weight = FloatArray(n) { items[it]?.weight ?: 0f }
    val bounded = constraints.hasBoundedWidth
    val max = if (bounded) constraints.maxWidth else Constraints.Infinity
    val placeables = arrayOfNulls<Placeable>(n)
    val widths = IntArray(n)
    // The rigid children at their own width; a growing one by its least width until its line is known.
    for (i in 0 until n) {
      if (weight[i] > 0f) {
        widths[i] = measurables[i].minIntrinsicWidth(constraints.maxHeight).coerceAtMost(max)
      } else {
        val p = measurables[i].measure(Constraints(0, max, 0, constraints.maxHeight))
        placeables[i] = p
        widths[i] = p.width
      }
    }
    val lines = if (bounded) lines(widths, gap, max) else listOf(0 until n).filter { n > 0 }
    // Each line's growing children share the room its rigid ones leave, by weight (all of it, when the row is bounded).
    for (line in lines) {
      val growing = line.filter { weight[it] > 0f }
      if (growing.isEmpty()) continue
      val rigid = line.filter { weight[it] == 0f }.sumOf { widths[it] } + gap * (line.count() - 1)
      val room = if (bounded) (max - rigid).coerceAtLeast(0) else growing.sumOf { widths[it] }
      val sum = growing.sumOf { weight[it].toDouble() }
      var left = room
      growing.forEachIndexed { k, i ->
        val share = if (!bounded) widths[i] else if (k == growing.lastIndex) left else (room * weight[i] / sum).toInt()
        left -= share
        val c = if (items[i]?.fill != false) Constraints(share, share, 0, constraints.maxHeight) else Constraints(0, share, 0, constraints.maxHeight)
        val p = measurables[i].measure(c)
        placeables[i] = p
        widths[i] = p.width
      }
    }
    val lineWidths = lines.map { line -> line.sumOf { widths[it] } + gap * (line.count() - 1) }
    val lineHeights = lines.map { line -> line.maxOf { placeables[it]!!.height } }
    // As wide as its widest line, or all of its room when a line grows or `justify` spreads it.
    val fills = bounded && (justify != Justify.start || weight.any { it > 0f })
    val width = (if (fills) max else lineWidths.maxOrNull() ?: 0).coerceIn(constraints.minWidth, if (bounded) max else Int.MAX_VALUE)
    val content = lineHeights.sum() + lineGap * (lines.size - 1).coerceAtLeast(0)
    val height = content.coerceIn(constraints.minHeight, constraints.maxHeight)
    return layout(width, height) {
      var y = 0
      lines.forEachIndexed { l, line ->
        val (lead, extra) = justifySpread(justify, (width - lineWidths[l]).toFloat(), line.count())
        var x = lead
        for (i in line) {
          val p = placeables[i]!!
          val dy = (items[i]?.align ?: across).align(p.height, lineHeights[l])
          p.placeRelative(kotlin.math.round(x).toInt(), y + dy)
          x += p.width + gap + extra
        }
        y += lineHeights[l] + lineGap
      }
    }
  }

  override fun IntrinsicMeasureScope.minIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int): Int =
    measurables.maxOfOrNull { it.minIntrinsicWidth(height) } ?: 0

  override fun IntrinsicMeasureScope.maxIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int): Int =
    measurables.sumOf { it.maxIntrinsicWidth(height) } + spacing.roundToPx() * (measurables.size - 1).coerceAtLeast(0)

  /** The lines' heights at `width`, each child at its own width (a growing one at its least). */
  private fun IntrinsicMeasureScope.height(measurables: List<IntrinsicMeasurable>, width: Int, least: Boolean): Int {
    if (measurables.isEmpty()) return 0
    val widths = IntArray(measurables.size) { i ->
      val m = measurables[i]
      (if ((item(m)?.weight ?: 0f) > 0f) m.minIntrinsicWidth(Constraints.Infinity) else m.maxIntrinsicWidth(Constraints.Infinity)).coerceAtMost(width)
    }
    val lines = if (width == Constraints.Infinity) listOf(measurables.indices) else lines(widths, spacing.roundToPx(), width)
    val heights = lines.map { line ->
      line.maxOf { if (least) measurables[it].minIntrinsicHeight(widths[it]) else measurables[it].maxIntrinsicHeight(widths[it]) }
    }
    return heights.sum() + lineSpacing.roundToPx() * (lines.size - 1)
  }

  override fun IntrinsicMeasureScope.minIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int): Int =
    height(measurables, width, least = true)

  override fun IntrinsicMeasureScope.maxIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int): Int =
    height(measurables, width, least = false)
}
