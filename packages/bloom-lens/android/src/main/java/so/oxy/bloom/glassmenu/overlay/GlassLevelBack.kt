package so.oxy.bloom.glassmenu.overlay

import so.oxy.bloom.glassmenu.motion.GlassSpring
import so.oxy.bloom.glassmenu.motion.GlassSpringSpec

/** A scrollable submenu shares its glass with the parent. Only their rows slide.
 * Keep both pages through the release so a commit at low progress is continuous. */
internal class GlassLevelBack<T>(
  val submenu: T,
  val submenuScroll: Float,
  val parent: T,
  val parentScroll: Float,
  private val fromRight: Boolean,
) {
  private val slide = GlassSpring(.001f, .01f)
  val progress: Float get() = slide.value.coerceIn(0f, 1f)
  val moving: Boolean get() = !slide.isSettled

  fun drag(progress: Float) {
    if (progress.isFinite()) slide.reset(progress.coerceIn(0f, 1f))
  }

  // Accessibility and hit testing take the system's decision immediately,
  // even if the rows still have some distance to travel.
  fun finish(commit: Boolean, spring: GlassSpringSpec): T {
    slide.target(if (commit) 1f else 0f, spring)
    return if (commit) parent else submenu
  }

  fun advance(seconds: Float) = slide.advance(seconds)

  fun childOffset(width: Float): Float = if (fromRight) -width * progress else width * progress
  fun parentOffset(width: Float): Float = childOffset(width) + if (fromRight) width else -width

  fun between(start: Float, end: Float): Float = start + (end - start) * progress
}
