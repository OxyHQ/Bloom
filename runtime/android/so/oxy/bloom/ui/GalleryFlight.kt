// The media viewer's flight on Android, no Compose (held to the DOM's `galleryFrame`, `gallery.ts`, by
// tests/jvm/GalleryFlightConformance.kt): the kit's `flight` value, 0 the picture on the thumbnail it was opened from, 1 the
// picture where the drag has it (`ZoomableMediaGalleryBase.tsx`'s `mediaStyle`, with the thumbnail's crop and corner).
// Written into every app: `Image.kt` records its pictures under a view that presents the viewer as these sources.
package so.oxy.bloom.ui

/** A thumbnail on screen, in px: its box, and whether its picture fills it (`cover`) or fits in it (`contain`). */
data class GalleryFlightSource(
  val x: Float,
  val y: Float,
  val width: Float,
  val height: Float,
  val contain: Boolean = false,
)

/**
 * One frame: the viewer's translation and scale about its middle, and, while the flight is under way from a thumbnail, the
 * part of the fitted picture that shows ([clipLeft], [clipTop] in from the viewer's edges on each side, a [clipRadius] corner,
 * all in the viewer's own px, before its scale); [clipped] false once the picture is in its place.
 */
data class GalleryFlightFrame(
  val x: Float,
  val y: Float,
  val scale: Float,
  val clipped: Boolean = false,
  val clipLeft: Float = 0f,
  val clipTop: Float = 0f,
  val clipRadius: Float = 0f,
)

// One reversible fade, including an interrupted Back gesture. Let the two
// sets of aligned buttons crossfade, but never stack two sets of labels.
private const val COVERED = 0.8f

fun galleryCanvasAlpha(progress: Float) = (progress / COVERED).coerceIn(0f, 1f)
fun galleryDetailsAlpha(progress: Float) = ((progress - COVERED) / (1f - COVERED)).coerceIn(0f, 1f)

/** Space on either side of a centred photo, when both gutters fit a complete control group. */
fun gallerySideWidth(width: Float, height: Float, ratio: Float, minimum: Int): Int {
  if (width <= height || height <= 0f || ratio <= 0f) return 0
  val room = ((width - height * ratio) / 2f).toInt()
  return if (room >= minimum) room else 0
}

/**
 * Keep an unobstructed photo centred. If it meets a control, move it just enough
 * to clear that edge, shrinking only when it cannot fit between the two. The
 * detail transition is a transform, so a tap cannot resize the pager mid-flight.
 */
fun galleryLanding(
  height: Float,
  pictureHeight: Float,
  top: Float,
  bottom: Float,
  details: Float,
  safeBottom: Float = 0f,
): GalleryFlightFrame {
  // A tap removes the strip, never Close, Share or the system gesture area.
  val foot = safeBottom + (bottom - safeBottom) * details
  if (pictureHeight <= 0f || top + foot >= height) return GalleryFlightFrame(0f, 0f, 1f)
  val shown = minOf(pictureHeight, height - top - foot)
  val margin = (height - shown) / 2f
  val shift = maxOf(top - margin, 0f) - maxOf(foot - margin, 0f)
  return GalleryFlightFrame(0f, shift, shown / pictureHeight)
}

/** `corner` against a picture of [width] by [height]: [circle] a circle at every size, else [corner] px at most half its side. */
fun galleryCornerPx(corner: Float, circle: Boolean, width: Float, height: Float): Float {
  val half = minOf(width, height) / 2f
  return if (circle) half else minOf(corner, half)
}

/**
 * The viewer ([stageWidth] by [stageHeight], the picture [boxWidth] by [boxHeight] in its middle) at [t] of the flight from
 * [source], dragged to [dragX], [dragY] at [dragScale]. At 0 the picture's middle is the thumbnail's and it covers it (fits in
 * it, for `contain`), clipped to it at the thumbnail's corner; the clip opens and the corner eases to the fitted picture's as
 * [t] grows. With no thumbnail it scales from [fallbackScale] at the centre (the kit's `originScale` without a rect).
 */
fun galleryFlightFrame(
  stageWidth: Float,
  stageHeight: Float,
  boxWidth: Float,
  boxHeight: Float,
  source: GalleryFlightSource?,
  corner: Float,
  circle: Boolean,
  t: Float,
  dragX: Float = 0f,
  dragY: Float = 0f,
  dragScale: Float = 1f,
  fallbackScale: Float = 1f,
): GalleryFlightFrame {
  if (source == null || boxWidth <= 0f || boxHeight <= 0f) {
    return GalleryFlightFrame(dragX * t, dragY * t, fallbackScale + (dragScale - fallbackScale) * t)
  }
  val sx = source.width / boxWidth
  val sy = source.height / boxHeight
  val originScale = if (source.contain) minOf(sx, sy) else maxOf(sx, sy)
  val originX = source.x + source.width / 2f - stageWidth / 2f
  val originY = source.y + source.height / 2f - stageHeight / 2f
  val scale = originScale + (dragScale - originScale) * t
  val x = originX + (dragX - originX) * t
  val y = originY + (dragY - originY) * t
  if (t >= 1f) return GalleryFlightFrame(x, y, scale)
  // The part of the fitted picture the thumbnail shows, in the picture's own px, opening to all of it.
  val insetX = maxOf(0f, (boxWidth - source.width / originScale) / 2f) * (1f - t)
  val insetY = maxOf(0f, (boxHeight - source.height / originScale) / 2f) * (1f - t)
  val shownWidth = boxWidth - insetX * 2f
  val shownHeight = boxHeight - insetY * 2f
  // The corner on screen, from the thumbnail's to the fitted picture's, in the picture's own px (the viewer is scaled).
  val from = galleryCornerPx(corner, circle, source.width, source.height)
  val to = galleryCornerPx(corner, circle, boxWidth, boxHeight)
  val radius = minOf((from + (to - from) * t) / maxOf(scale, 1e-3f), minOf(shownWidth, shownHeight) / 2f)
  return GalleryFlightFrame(
    x,
    y,
    scale,
    clipped = true,
    clipLeft = (stageWidth - boxWidth) / 2f + insetX,
    clipTop = (stageHeight - boxHeight) / 2f + insetY,
    clipRadius = radius,
  )
}
