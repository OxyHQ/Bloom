package so.oxy.bloom.glassmenu.presentation

import android.graphics.RectF
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MatchedSheetMotionTest {
  @Test fun everyEdgeMovesBetweenItsEndpointsDuringOpenCloseAndCancelledBack() {
    val origin = RectF(603f, 207f, 897f, 334f)
    val destination = RectF(0f, 410f, 1080f, 2410f)
    val motion = MatchedSheetMotion()
    motion.initialize(origin, destination, 69f)

    fun advanceTo(target: RectF) {
      val previous = RectF(motion.bounds)
      var count = 0
      do {
        val done = motion.advanceBy(1f / 120f)
        fun towards(from: Float, next: Float, end: Float) {
          assertTrue("$next left the interval $from to $end", next in minOf(from, end)..maxOf(from, end))
        }
        val now = motion.bounds
        towards(previous.left, now.left, target.left)
        towards(previous.top, now.top, target.top)
        towards(previous.right, now.right, target.right)
        towards(previous.bottom, now.bottom, target.bottom)
        previous.set(now)
        assertTrue(++count <= 40)
      } while (!done)
      assertEquals(target, motion.bounds)
    }

    motion.retarget(true)
    advanceTo(destination)
    motion.retarget(false)
    motion.beginScrub()
    motion.scrubTo(.6f)
    assertEquals(.4f, motion.progress, .001f)
    val partial = RectF(motion.bounds)
    motion.scrubTo(.2f)
    assertTrue(motion.bounds.bottom > partial.bottom)
    motion.scrubTo(.6f)
    assertEquals(partial, motion.bounds)
    motion.endScrub(false)
    assertEquals(partial, motion.bounds)
    advanceTo(destination)
    motion.retarget(false)
    advanceTo(origin)
  }
}
