package so.oxy.bloom.glassmenu.overlay

import kotlin.math.max
import kotlin.math.min

/**
 * A menu grows out of its trigger (ADR 0015): its left edge, so that its corner sits on the trigger's matching corner. A menu that
 * opens from the right shares the trigger's right edge, else its left edge (centred: under the trigger's middle). It is kept
 * [margin] inside the window, or at the trigger's own edge when that is closer to the window's (a toolbar button 12 dp from the
 * edge keeps its corner, not the 16 dp margin). Vertically the session already starts from the trigger: down from its top, up from
 * its bottom only when it does not fit below. Pure, so `tests/jvm/GlassMenuPlacementConformance.kt` runs it on the JVM.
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
