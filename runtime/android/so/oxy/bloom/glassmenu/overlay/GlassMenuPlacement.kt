package so.oxy.bloom.glassmenu.overlay

import kotlin.math.max
import kotlin.math.min

/**
 * A menu grows out of its trigger (ADR 0015): its left edge, so that its corner sits on the trigger's matching corner. A menu that
 * opens from the right shares the trigger's right edge, else its left edge (centred: under the trigger's middle). It is kept
 * [margin] inside the window, or at the trigger's own edge when that is closer to the window's (a toolbar button 12 dp from the
 * edge keeps its corner, not the 16 dp margin). Vertically see [glassMenuOpensAbove] and [glassMenuTop]. Pure, so
 * `tests/jvm/GlassMenuPlacementConformance.kt` runs them on the JVM.
 */
internal fun glassMenuLeft(
  triggerLeft: Float,
  triggerRight: Float,
  width: Float,
  windowWidth: Float,
  margin: Float,
  fromRight: Boolean,
  centerX: Float? = null,
): Float {
  val minLeft = min(margin, max(0f, triggerLeft))
  val maxRight = max(windowWidth - margin, min(windowWidth, triggerRight))
  val left = when {
    centerX != null -> centerX - width / 2f
    fromRight -> triggerRight - width
    else -> triggerLeft
  }
  return left.coerceIn(minLeft, max(maxRight - width, minLeft))
}

/**
 * Whether a menu [height] tall opens up (its foot at [aboveEdge], the trigger's bottom) rather than down (its top at [belowEdge], the
 * trigger's top), in a window from [top] to [bottom]: down when it fits below; up when only that fits, else the side with more room. The
 * web's `placeFromTrigger` decides the same.
 */
internal fun glassMenuOpensAbove(aboveEdge: Float, belowEdge: Float, height: Float, top: Float, bottom: Float): Boolean {
  if (belowEdge + height <= bottom) return false
  return aboveEdge - height >= top || aboveEdge - top > bottom - belowEdge
}

/** The menu's top: from its trigger on the side it opens to, clamped inside [rangeStart]..[rangeEnd] so it always fits the window. */
internal fun glassMenuTop(
  aboveEdge: Float,
  belowEdge: Float,
  height: Float,
  opensAbove: Boolean,
  rangeStart: Float,
  rangeEnd: Float,
): Float = (if (opensAbove) aboveEdge - height else belowEdge).coerceIn(rangeStart, max(rangeEnd - height, rangeStart))
