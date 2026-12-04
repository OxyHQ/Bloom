package so.oxy.bloom.glassmenu.presentation

import android.graphics.RectF
import kotlin.math.abs
import kotlin.math.min

/** One contour joins a sheet to its origin in either direction, including interactive Back. */
internal class MatchedSheetMotion {
  val bounds = RectF()
  private val source = RectF()
  private val destination = RectF()
  private var destinationRadius = 0f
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

  fun initialize(from: RectF, to: RectF, toRadius: Float) {
    expanded = false
    scrubbing = false
    start = 0f
    time = 0f
    progress = 0f
    updateEndpoints(from, to, toRadius)
  }

  fun updateEndpoints(from: RectF, to: RectF, toRadius: Float) {
    source.set(from)
    destination.set(to)
    destinationRadius = min(toRadius, min(to.width(), to.height()) * .5f)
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
    fun mix(a: Float, b: Float) = a + (b - a) * progress
    bounds.set(mix(source.left, destination.left), mix(source.top, destination.top),
      mix(source.right, destination.right), mix(source.bottom, destination.bottom))
    radius = mix(min(source.width(), source.height()) * .5f, destinationRadius)
  }
}
