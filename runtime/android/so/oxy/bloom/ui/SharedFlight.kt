// The geometry of a shared view's move on Android (`.sharedElement`, SharedElements.kt), no Compose, so a JVM harness holds it to the
// DOM's `sharedFrame` (tests/jvm/SharedFlightConformance.kt against `shared-element.ts`).
package so.oxy.bloom.ui

/** A rectangle on screen, in px. */
data class SharedRect(val x: Float, val y: Float, val width: Float, val height: Float)

/**
 * One frame of the move: the view that comes drawn with its top-left corner at [left], [top] and scaled by [scale], clipped to [clip]
 * (on screen) at the corner [radius].
 */
data class SharedFlightFrame(val left: Float, val top: Float, val scale: Float, val clip: SharedRect, val radius: Float)

/** Where a picture of [naturalWidth] by [naturalHeight] is drawn in [box]: whole inside it ([cover] false) or filling it, centred. */
fun sharedFittedFrame(box: SharedRect, naturalWidth: Float, naturalHeight: Float, cover: Boolean): SharedRect {
  if (naturalWidth <= 0f || naturalHeight <= 0f) return box
  val sx = box.width / naturalWidth
  val sy = box.height / naturalHeight
  val scale = if (cover) maxOf(sx, sy) else minOf(sx, sy)
  val w = naturalWidth * scale
  val h = naturalHeight * scale
  return SharedRect(box.x + (box.width - w) / 2f, box.y + (box.height - h) / 2f, w, h)
}

private fun mix(a: Float, b: Float, t: Float) = a + (b - a) * t

/**
 * The view of the box [to] at [t] of its move from the box [from] (0 where it leaves, 1 where it is). What moves is the picture: the media
 * both views show ([fromContent], [toContent]: where each draws its frame) goes from where the view that leaves drew it to where the one
 * that comes draws it, so a video whole in a feed's card and filling a reel changes its fit on the same curve as its box. With no media on
 * either end the view covers the box it leaves. The clip goes from box to box, its corner from [fromCorner] to [toCorner].
 */
fun sharedFlightFrame(
  from: SharedRect,
  to: SharedRect,
  fromContent: SharedRect?,
  toContent: SharedRect?,
  fromCorner: Float,
  toCorner: Float,
  t: Float,
): SharedFlightFrame {
  val p = t.coerceIn(0f, 1f)
  val start: SharedRect
  val end: SharedRect
  if (fromContent != null && toContent != null && toContent.width > 0f) {
    start = fromContent
    end = toContent
  } else {
    val cover = maxOf(from.width / to.width, from.height / to.height)
    val w = to.width * cover
    val h = to.height * cover
    start = SharedRect(from.x + (from.width - w) / 2f, from.y + (from.height - h) / 2f, w, h)
    end = to
  }
  val x = mix(start.x, end.x, p)
  val y = mix(start.y, end.y, p)
  val scale = mix(start.width, end.width, p) / end.width
  val clip = SharedRect(mix(from.x, to.x, p), mix(from.y, to.y, p), mix(from.width, to.width, p), mix(from.height, to.height, p))
  val radius = minOf(mix(fromCorner, toCorner, p), minOf(clip.width, clip.height) / 2f)
  return SharedFlightFrame(x - (end.x - to.x) * scale, y - (end.y - to.y) * scale, scale, clip, radius)
}
