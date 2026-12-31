package so.oxy.bloom.glassmenu.presentation

import android.graphics.RectF
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** One contour joins a sheet to its origin in either direction, including interactive Back. */
internal class MatchedSheetMotion {
  val bounds = RectF()
  private val source = RectF()
  private val destination = RectF()
  private val handoff = RectF()
  private var destinationRadius = 0f
  private var menuRadius: Float? = null
  var radius = 0f
    private set
  var progress = 0f
    private set
  var expanded = false
    private set
  var scrubbing = false
    private set
  private var start = 0f
  private var time = 0f

  fun initialize(from: RectF, to: RectF, toRadius: Float, fromMenu: Float? = null) {
    expanded = false
    scrubbing = false
    start = 0f
    time = 0f
    progress = 0f
    updateEndpoints(from, to, toRadius, fromMenu)
  }

  fun updateEndpoints(from: RectF, to: RectF, toRadius: Float, fromMenu: Float? = null) {
    menuRadius = fromMenu
    source.set(from)
    destination.set(to)
    destinationRadius = min(toRadius, min(to.width(), to.height()) * .5f)
    // While its text and halo are visible, move the source at its original aspect ratio.
    // Limit growth to the dimensions both endpoints permit; if one axis shrinks while the
    // other grows, the control can translate without stretching in either direction.
    val sx = to.width() / from.width()
    val sy = to.height() / from.height()
    val scale = when {
      sx > 1f && sy > 1f -> minOf(1.12f, sx, sy)
      sx < 1f && sy < 1f -> maxOf(.88f, sx, sy)
      else -> 1f
    }
    val width = from.width() * scale
    val height = from.height() * scale
    val maxShift = min(from.width(), from.height()) * .55f
    fun leading(fromStart: Float, fromEnd: Float, toStart: Float, toEnd: Float, size: Float): Float {
      val fromCenter = (fromStart + fromEnd) * .5f
      val toCenter = (toStart + toEnd) * .5f
      val shift = ((toCenter - fromCenter) * SourceHandoff).coerceIn(-maxShift, maxShift)
      // Both the leading and trailing edges must remain between their own endpoints.
      val low = max(min(fromStart, toStart), min(fromEnd, toEnd) - size)
      val high = min(max(fromStart, toStart), max(fromEnd, toEnd) - size)
      return (fromCenter + shift - size * .5f).coerceIn(low, max(low, high))
    }
    val left = leading(from.left, from.right, to.left, to.right, width)
    val top = leading(from.top, from.bottom, to.top, to.bottom, height)
    handoff.set(left, top, left + width, top + height)
    position(progress)
  }

  fun retarget(open: Boolean) {
    expanded = open
    start = progress
    time = 0f
  }

  fun advanceBy(seconds: Float): Boolean {
    val target = if (expanded) 1f else 0f
    val duration = abs(target - start) * (if (expanded) .32f else .26f)
    time += seconds.coerceAtLeast(0f)
    if (time >= duration) {
      position(target)
      return true
    }
    val t = time / duration
    position(start + (target - start) * t * t * (3f - 2f * t))
    return false
  }

  fun beginScrub() {
    scrubbing = true
    start = progress
  }

  fun scrubTo(fraction: Float) {
    if (scrubbing) position(start * (1f - fraction.coerceIn(0f, 1f)))
  }

  fun endScrub(commit: Boolean) {
    scrubbing = false
    retarget(!commit)
  }

  private fun position(p: Float) {
    progress = p.coerceIn(0f, 1f)
    // Menu rows retain their type size at the leading edge. Its four sides can
    // therefore travel directly from the floating rectangle to the resting sheet.
    menuRadius?.let { corner ->
      fun edge(a: Float, b: Float) = a + (b - a) * progress
      bounds.set(edge(source.left, destination.left), edge(source.top, destination.top),
        edge(source.right, destination.right), edge(source.bottom, destination.bottom))
      radius = edge(corner, destinationRadius)
      return
    }
    val leavingSource = progress < SourceHandoff
    val a = if (leavingSource) source else handoff
    val b = if (leavingSource) handoff else destination
    val t = if (leavingSource) progress / SourceHandoff else (progress - SourceHandoff) / (1f - SourceHandoff)
    fun mix(from: Float, to: Float) = from + (to - from) * t
    bounds.set(mix(a.left, b.left), mix(a.top, b.top), mix(a.right, b.right), mix(a.bottom, b.bottom))
    val sourceRadius = min(a.width(), a.height()) * .5f
    val endRadius = if (leavingSource) min(b.width(), b.height()) * .5f else destinationRadius
    radius = mix(sourceRadius, endRadius)
  }

  companion object {
    const val SourceHandoff = .18f
  }
}
