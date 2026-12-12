// The geometry of a shared view's move on Android (`.sharedElement`, SharedElements.kt), no Compose, so a JVM harness holds it to the
// DOM's (tests/jvm/SharedFlightConformance.kt against `shared-element.ts`'s FLIP and `glass-presentation.ts`'s `matchedCardFrame`).
package so.oxy.bloom.ui

/**
 * One frame of the move, in px: the view drawn at [left], [top] scaled by [scale] about its top-left corner, clipped (in its own px,
 * before the scale) to the rectangle [clipLeft], [clipTop], [clipRight], [clipBottom] at the corner [radius].
 */
data class SharedFlightFrame(
  val left: Float,
  val top: Float,
  val scale: Float,
  val clipLeft: Float,
  val clipTop: Float,
  val clipRight: Float,
  val clipBottom: Float,
  val radius: Float,
)

/**
 * The view of the box [toX], [toY], [toW] by [toH] at [t] of its move from the box [fromX], [fromY], [fromW] by [fromH] (0 on the view it
 * leaves, 1 where it is): moved and scaled about its middle to cover the box it leaves, clipped to it at [fromCorner], the clip opening and
 * the corner easing to [toCorner] as [t] grows. At 1 it is where it is, whole.
 */
fun sharedFlightFrame(
  fromX: Float, fromY: Float, fromW: Float, fromH: Float,
  toX: Float, toY: Float, toW: Float, toH: Float,
  fromCorner: Float, toCorner: Float, t: Float,
): SharedFlightFrame {
  val p = t.coerceIn(0f, 1f)
  val cover = maxOf(fromW / toW, fromH / toH)
  val scale = cover + (1f - cover) * p
  val cx = fromX + fromW / 2f + (toX + toW / 2f - (fromX + fromW / 2f)) * p
  val cy = fromY + fromH / 2f + (toY + toH / 2f - (fromY + fromH / 2f)) * p
  val insetX = maxOf(0f, (toW - fromW / cover) / 2f) * (1f - p)
  val insetY = maxOf(0f, (toH - fromH / cover) / 2f) * (1f - p)
  val shown = minOf(toW - insetX * 2f, toH - insetY * 2f)
  val radius = minOf((fromCorner + (toCorner - fromCorner) * p) / maxOf(scale, 1e-3f), shown / 2f)
  return SharedFlightFrame(cx - toW * scale / 2f, cy - toH * scale / 2f, scale, insetX, insetY, toW - insetX, toH - insetY, radius)
}
