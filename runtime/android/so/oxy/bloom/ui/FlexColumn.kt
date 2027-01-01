package so.oxy.bloom.ui

import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measured
import androidx.compose.ui.layout.ParentDataModifier
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.VerticalAlignmentLine
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp

private class FlexColumnData(private val update: FlexItem.() -> Unit) : ParentDataModifier {
  override fun Density.modifyParentData(parentData: Any?): Any = ((parentData as? FlexItem) ?: FlexItem()).apply(update)
}

/** The scope a Bloom `VStack`'s content is in: Compose's `ColumnScope`, over a [FlexColumn]. */
object FlexColumnScope : ColumnScope {
  override fun Modifier.weight(weight: Float, fill: Boolean): Modifier {
    require(weight > 0f) { "invalid weight $weight; must be greater than zero" }
    return this.then(FlexColumnData { this.weight = weight; this.fill = fill })
  }

  override fun Modifier.align(alignment: Alignment.Horizontal): Modifier = this.then(FlexColumnData { alignX = alignment })

  override fun Modifier.alignBy(alignmentLine: VerticalAlignmentLine): Modifier = this

  override fun Modifier.alignBy(alignmentLineBlock: (Measured) -> Int): Modifier = this
}

/**
 * A Bloom stack's column, on React Native's pixel grid (`Grid.kt`): each child starts where its
 * unrounded top rounds to, the unrounded heights before it summed with the spacing, and the
 * column is as tall as its unrounded bottom rounds to. `.grow()` children share the room left by
 * weight, as Compose's `Column` gives it.
 */
@Composable @androidx.compose.ui.UiComposable
fun FlexColumn(
  spacing: Dp,
  across: Alignment.Horizontal,
  modifier: Modifier = Modifier,
  justify: Justify = Justify.start,
  content: @Composable ColumnScope.() -> Unit,
) {
  val ref = remember { GridRef() }
  Layout(content = { FlexColumnScope.content() }, modifier = modifier.gridRoot(ref)) { all, constraints ->
    // A pinned child (`.position`) is out of the flow: laid out over the column once it has its size.
    val pins = all.filter { it.isPinned }
    val measurables = if (pins.isEmpty()) all else all.filter { !it.isPinned }
    val own = ref.state
    val cx0 = own.cx
    val cy0 = own.cy
    val ax0 = own.ax
    val ay0 = own.ay
    val n = measurables.size
    val gap = spacing.roundToPx()
    val gapU = spacing.toPx()
    val items = measurables.map { it.parentData as? FlexItem }
    for (item in items) item?.axis = Axis.vertical
    val placeables = arrayOfNulls<Placeable>(n)
    val unroundedW = FloatArray(n)
    val unroundedH = FloatArray(n)
    val boundedH = constraints.hasBoundedHeight
    val maxH = if (boundedH) constraints.maxHeight else Constraints.Infinity
    // A shrink a row's factor carries (`.flexShrink`, written where no stack scope is: a helper's root, a slot, or a row's child
    // when the row turns vertical) gives way in a column as the column's own shrink does: measured after the rigid children, in
    // a share of the room left, no taller than its content (`weight(1f, fill = false)`). Only
    // when height is bounded. A scroll has no surplus to distribute or deficit to shrink away. Measure
    // growing children in order at their natural height there too, or a card's words collapse to zero.
    fun weight(i: Int): Float = if (!boundedH) 0f else items[i]?.let {
      if (it.weight > 0f) it.weight else if (it.shrink > 0f) 1f else 0f
    } ?: 0f
    fun fills(i: Int): Boolean = items[i]?.let { it.weight > 0f && it.fill } ?: true
    val cross = Constraints(0, constraints.maxWidth, 0, maxH)
    var used = if (n > 1) gap * (n - 1) else 0
    var accY = 0f
    // `.alignSelf(.stretch)`: as wide as the column (Yoga's `alignSelf: 'stretch'`), which is its room when that is fixed, else its
    // widest child's. Read from the children's widths before any is measured (a measurable is measured once a pass), and only when one
    // stretches. A post's date separator drew as wide as its label.
    val stretchW = when {
      items.none { it?.stretch == true } -> -1
      constraints.hasFixedWidth -> constraints.maxWidth
      else -> measurables.maxOf { it.maxIntrinsicWidth(Constraints.Infinity) }.coerceIn(constraints.minWidth, constraints.maxWidth)
    }
    fun measure(i: Int, given: Constraints) {
      val g = items[i]?.grid
      // The child's top: after the unrounded heights before it (exact for the rigid ones, which
      // come first in order; a growing child's is set when it is measured, after them).
      g?.reset(cx0, gridCarry(cy0 + accY), ax0, ay0)
      val c = if (stretchW >= 0 && items[i]?.stretch == true) given.copy(minWidth = stretchW, maxWidth = stretchW) else given
      val p = measurables[i].measure(c)
      placeables[i] = p
      unroundedW[i] = gridLength(g?.uw, p.width)
      unroundedH[i] = gridLength(g?.uh, p.height)
    }
    for (i in 0 until n) {
      if (weight(i) > 0f) {
        accY += gapU
        continue
      }
      // A fixed .shrink(.never) frame may extend beyond a clipped column. Give just
      // that frame its own height. Flexible and scrolling children still need a bound.
      val item = items[i]
      val fixed = if (item?.shrink == 0f) item.grid.outerFrame?.height else null
      val room = if (boundedH) (maxH - used).coerceAtLeast(0) else Constraints.Infinity
      val limit = if (fixed != null && fixed.value.isFinite()) maxOf(room, kotlin.math.ceil(fixed.toPx()).toInt()) else room
      measure(i, cross.copy(maxHeight = limit))
      used += placeables[i]!!.height
      accY += unroundedH[i] + gapU
    }
    val growing = (0 until n).filter { weight(it) > 0f }
    if (growing.isNotEmpty()) {
      val room = if (boundedH) (maxH - used).coerceAtLeast(0) else 0
      val sum = growing.sumOf { weight(it).toDouble() }
      // A filling child's unrounded height is its share of the room, not its content's, so the
      // children below it start where it ends, as under Yoga's flex-grow.
      val rigidU = (0 until n).filter { weight(it) == 0f }.sumOf { unroundedH[it].toDouble() }
      val roomU = if (boundedH) (maxH - gapU * (n - 1) - rigidU.toFloat()).coerceAtLeast(0f) else 0f
      var left = room
      accY = 0f
      growing.forEachIndexed { k, i ->
        val share = if (k == growing.lastIndex) left else (room * weight(i) / sum).toInt()
        left -= share
        val fill = fills(i)
        val c = if (fill) cross.copy(minHeight = share, maxHeight = share) else cross.copy(maxHeight = share)
        measure(i, c)
        if (fill && boundedH) unroundedH[i] = (roomU * weight(i) / sum).toFloat()
        used += placeables[i]!!.height
      }
    }
    // On the grid: each child at its unrounded top rounded.
    val ys = IntArray(n)
    accY = 0f
    for (i in 0 until n) {
      ys[i] = gridRound(cy0 + accY).toInt()
      accY += unroundedH[i] + gapU
    }
    val contentH = if (n > 0) accY - gapU else 0f
    val contentW = (0 until n).maxOfOrNull { unroundedW[it] } ?: 0f
    val bottom = (0 until n).maxOfOrNull { ys[it] + placeables[it]!!.height } ?: 0
    val width = maxOf(
      (placeables.maxOfOrNull { it?.width ?: 0 } ?: 0),
      gridRound(cx0 + contentW).toInt(),
    ).coerceIn(constraints.minWidth, constraints.maxWidth)
    val contentBottom = maxOf(bottom, gridRound(cy0 + contentH).toInt())
    var height = contentBottom.coerceIn(constraints.minHeight, if (boundedH) maxH else Int.MAX_VALUE)
    // `.justify(…)` other than `start`: the column spreads what is left of its height over its children. Bounded, it takes the height it
    // has; unbounded (in a scroll), its height is its content's or its least one (`.frame(minHeight:)`, CSS's `min-height` beside
    // `justify-content`), whichever is taller: a TV hero's words, `.justify(.end).frame(minHeight: 300)` in a page that scrolls, sat at
    // the top of their 300 points instead of at the bottom.
    if (justify != Justify.start && (boundedH || height > contentBottom)) {
      if (boundedH) height = maxH
      val (lead, extra) = justifySpread(justify, height - (cy0 + contentH), n)
      for (i in 0 until n) ys[i] = gridRound(cy0 + lead + extra * i + (ys[i] - gridRound(cy0))).toInt()
    }
    own.uw = contentW
    own.uh = contentH
    val ltr = layoutDirection == androidx.compose.ui.unit.LayoutDirection.Ltr
    val pinned = measurePinned(pins, width, height, staticX = { w ->
      when (across) {
        Alignment.Start -> if (ltr) 0 else width - w
        Alignment.End -> if (ltr) width - w else 0
        else -> (width - w) / 2
      }
    })
    layout(width, height) {
      fun placeFlow(i: Int) {
        val p = placeables[i] ?: return
        val align = items[i]?.alignX ?: across
        val x = when (align) {
          Alignment.Start -> 0
          Alignment.End -> width - p.width
          else -> (gridRound(cx0 + (maxOf(contentW, width.toFloat()) - unroundedW[i]) / 2f) - gridRound(cx0)).toInt()
        }
        p.placeRelative(x, ys[i])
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
