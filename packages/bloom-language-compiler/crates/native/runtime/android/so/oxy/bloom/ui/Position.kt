// `.position(…)` for the kotlin-compose backend (ADR 0003): a view pinned to its parent's edges,
// out of the flow, as React Native lays out an absolute view (`position: 'absolute'`).
package so.oxy.bloom.ui

import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.ParentDataModifier
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection

/** A pinned view's distance from each edge of its parent; `null` is an edge it is not pinned to. */
internal class Pinned(
  val top: Dp?,
  val bottom: Dp?,
  val start: Dp?,
  val end: Dp?,
  val left: Dp?,
  val right: Dp?,
)

private class PinnedData(private val pinned: Pinned) : ParentDataModifier {
  override fun Density.modifyParentData(parentData: Any?): Any =
    ((parentData as? FlexItem) ?: FlexItem()).apply { this.pinned = this@PinnedData.pinned }
}

/**
 * `.position({ top: .none, leading: .none })`, `.position(right: .lg, top: insets.top + 8)`: the
 * view is pinned to its parent's edges, each a token or points (`-sm` pulls it past the edge). It
 * leaves the parent's flow (it takes no room, and the parent's size is its other children's) and
 * is drawn over the box the parent lays its children out in. A view pinned to both sides of an
 * axis is as long as the room between them; to neither, it sits where the parent would put its
 * first child on that axis. `leading`/`trailing` follow the layout direction, `left`/`right` do
 * not; `horizontal` and `vertical` are both sides of the axis.
 *
 * The box is inside the parent's own padding (Compose's padding is the parent's modifier), where
 * React Native measures an absolute view from the parent's padding box.
 */
fun Modifier.bloomPosition(
  top: Any? = null,
  bottom: Any? = null,
  leading: Any? = null,
  trailing: Any? = null,
  left: Any? = null,
  right: Any? = null,
  horizontal: Any? = null,
  vertical: Any? = null,
): Modifier {
  val h = length(horizontal)
  val v = length(vertical)
  return this.then(
    PinnedData(
      Pinned(
        top = length(top) ?: v,
        bottom = length(bottom) ?: v,
        start = length(leading) ?: h,
        end = length(trailing) ?: h,
        left = length(left),
        right = length(right),
      ),
    ),
  )
}

/** Whether a child is pinned (`.position`): out of its parent's flow. */
internal val Measurable.isPinned: Boolean get() = (parentData as? FlexItem)?.pinned != null

/**
 * The pinned children of a `width` × `height` box, measured, with where each goes: `staticX` and
 * `staticY` place one on an axis it is pinned to neither side of (its parent's first-child spot).
 */
internal fun MeasureScope.measurePinned(
  pins: List<Measurable>,
  width: Int,
  height: Int,
  staticX: (Int) -> Int = { 0 },
  staticY: (Int) -> Int = { 0 },
): List<Pair<Placeable, IntOffset>> = pins.map { m ->
  val p = (m.parentData as FlexItem).pinned!!
  val ltr = layoutDirection == LayoutDirection.Ltr
  val l = (p.left ?: if (ltr) p.start else p.end)?.roundToPx()
  val r = (p.right ?: if (ltr) p.end else p.start)?.roundToPx()
  val t = p.top?.roundToPx()
  val b = p.bottom?.roundToPx()
  val roomW = (width - (l ?: 0) - (r ?: 0)).coerceAtLeast(0)
  val roomH = (height - (t ?: 0) - (b ?: 0)).coerceAtLeast(0)
  // Pinned to both sides, an axis is the room between them. Otherwise its width wraps at the
  // room (Yoga constrains an absolute view's width to its owner's, so text wraps there) and its
  // height is its own: a `.frame(height:)` taller than the parent overflows it, as Yoga's does,
  // rather than being cut to the parent's height.
  val bothV = t != null && b != null
  val c = Constraints(
    minWidth = if (l != null && r != null) roomW else 0,
    maxWidth = roomW,
    minHeight = if (bothV) roomH else 0,
    maxHeight = if (bothV) roomH else Constraints.Infinity,
  )
  val placeable = m.measure(c)
  val x = when {
    l != null -> l
    r != null -> width - placeable.width - r
    else -> staticX(placeable.width)
  }
  val y = when {
    t != null -> t
    b != null -> height - placeable.height - b
    else -> staticY(placeable.height)
  }
  placeable to IntOffset(x, y)
}
