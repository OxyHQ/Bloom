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
