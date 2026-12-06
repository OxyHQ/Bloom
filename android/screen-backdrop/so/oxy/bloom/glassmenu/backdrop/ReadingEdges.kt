package so.oxy.bloom.glassmenu.backdrop

import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Shader

/** Masks the reading layer, leaving the wallpaper and the actual panel beneath it intact.
 * Only the finite transition strip gets an offscreen layer; covered rows aren't submitted. */
class ReadingEdges {
  private class Band {
    var owner: Any? = null
    val bounds = Rect()
    val fade = Rect()
    val mask = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) }
    var opacity = 0f
    var length = 0
    var positions: FloatArray? = null
    var covered: FloatArray? = null
  }
  private val top = Band()
  private val bottom = Band()
  private val union = Rect()
  private val clipBounds = Rect()
  var revision = 0
    private set

  /**
   * [positions] and [covered] (the top band only) replace the straight ramp by a profile: how much of the content the
   * edge covers at each position (0 at the covered side, 1 at the far side), so the content comes back on the same
   * curve as the blur strip drawn over it (the top toolbar's smoothstep, flat where it starts and ends).
   */
  fun set(
    owner: Any, lower: Boolean, rect: Rect, length: Int, opacity: Float,
    positions: FloatArray? = null, covered: FloatArray? = null,
  ): Boolean {
    val band = if (lower) bottom else top
    if (opacity <= 0f || rect.isEmpty || length < 1) return remove(owner, lower)
    if (band.owner === owner && band.bounds == rect && band.length == length && band.opacity == opacity &&
      band.positions === positions && band.covered === covered) return false
    band.owner = owner
    band.bounds.set(rect)
    band.length = length
    band.opacity = opacity
    band.positions = positions
    band.covered = covered
    val span = minOf(length, rect.height())
    band.fade.set(rect)
    if (lower) band.fade.bottom = rect.top + span else band.fade.top = rect.bottom - span
    val transparent = ((255f * (1f - opacity)).toInt().coerceIn(0, 255) shl 24)
    val start = if (lower) band.fade.bottom else band.fade.top
    val end = if (lower) band.fade.top else band.fade.bottom
    band.mask.shader = if (!lower && positions != null && covered != null && positions.size == covered.size && positions.size > 1) {
      val alphas = IntArray(covered.size) { i ->
        (255f * (1f - opacity * covered[i])).toInt().coerceIn(0, 255) shl 24
      }
      LinearGradient(0f, start.toFloat(), 0f, end.toFloat(), alphas, positions, Shader.TileMode.CLAMP)
    } else {
      LinearGradient(0f, start.toFloat(), 0f, end.toFloat(),
        transparent, android.graphics.Color.BLACK, Shader.TileMode.CLAMP)
    }
    revision++
    return true
  }

  fun remove(owner: Any, lower: Boolean): Boolean {
    val band = if (lower) bottom else top
    if (band.owner !== owner) return false
    band.owner = null
    band.opacity = 0f
    band.mask.shader = null
    revision++
    return true
  }

  fun draw(canvas: Canvas, content: () -> Unit) {
    if (top.owner == null && bottom.owner == null) { content(); return }
    val base = canvas.save()
    if (top.owner != null) canvas.clipOutRect(top.bounds)
    if (bottom.owner != null) canvas.clipOutRect(bottom.bounds)
    if (canvas.getClipBounds(clipBounds)) content()
    canvas.restoreToCount(base)

    if (top.owner != null && bottom.owner != null && Rect.intersects(top.bounds, bottom.bounds)) {
      // A tall keyboard or a short window may make the edges meet. Mask their intersection once.
      union.set(top.bounds)
      union.union(bottom.bounds)
      val outer = canvas.save()
      if (canvas.clipRect(union)) {
        val layer = canvas.saveLayer(null, null)
        content()
        canvas.drawRect(top.bounds, top.mask)
        canvas.drawRect(bottom.bounds, bottom.mask)
        canvas.restoreToCount(layer)
      }
      canvas.restoreToCount(outer)
    } else {
      drawBand(canvas, top, content)
      drawBand(canvas, bottom, content)
    }
  }

  private fun drawBand(canvas: Canvas, band: Band, content: () -> Unit) {
    if (band.owner == null) return
    val clip = canvas.save()
    // Fully covered content contributes nothing outside the fade. Keep the panel/underlay visible.
    if (canvas.clipRect(if (band.opacity >= 1f) band.fade else band.bounds)) {
      val layer = canvas.saveLayer(null, null)
      content()
      canvas.drawRect(band.bounds, band.mask)
      canvas.restoreToCount(layer)
    }
    canvas.restoreToCount(clip)
  }
}

interface ReadingContent {
  val readingEdges: ReadingEdges
}
