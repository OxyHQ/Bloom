// Where a list's floating view hangs (`.floatingContent`, an "N new posts" pill), with no Compose, so the JVM holds it to its cases
// (tests/jvm/FloatingLineConformance.kt). The web's rule (`nodes.css`: the line at the pinned row's bottom edge) and iOS's
// (`bloomFloatingLineTop`) are the same.

package so.oxy.bloom.ui

import kotlin.math.max

/**
 * How far below the list's padding line (the top toolbar's foot) a floating view hangs: at the foot of the first row the list pins
 * (`.stickyIndices`, a profile's tab strip) wherever that row is on screen — under it where it sits in the flow, under it once it is stuck
 * at the padding line — and never above the padding line. [pinnedOffset] is the pinned row's top from the padding line (the lazy list's item
 * offset: 0 while it is stuck, more while the rows above it are in sight, less once the next pinned row pushes it off) and [pinnedSize] its
 * height; a list with no pinned row, or one whose pinned row is not laid out (scrolled away), hangs it at the padding line.
 */
internal fun floatingLineTop(pinnedOffset: Int?, pinnedSize: Int): Int =
  if (pinnedOffset == null) 0 else max(0, pinnedOffset + pinnedSize)

/**
 * With a row that is top chrome for the floating view (`.floatingContentAnchor()`: Mention's "What's new?" composer under Home's tabs): the
 * line hangs from the lower of the pinned row's foot ([floatingLineTop]) and that row's foot while it is laid out, so the pill is under the
 * composer while the composer is on screen and under the stuck tabs once the composer has gone up under them. [anchorOffset] is the anchor
 * row's top from the padding line (null: not laid out, scrolled away) and [anchorSize] its height. The web's rule (`nodes.css`: max(the anchor
 * row's foot, the chrome's foot + the pinned row's height)) and iOS's are the same for an anchor row under the pinned row.
 */
internal fun floatingLineTop(pinnedOffset: Int?, pinnedSize: Int, anchorOffset: Int?, anchorSize: Int): Int {
  val under = floatingLineTop(pinnedOffset, pinnedSize)
  return if (anchorOffset == null) under else max(under, anchorOffset + anchorSize)
}
