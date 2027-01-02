package so.oxy.bloom.glassmenu.overlay

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import so.oxy.bloom.glassmenu.motion.GlassMotion
import kotlin.math.abs

class GlassLevelBackTest {
  private val speeds = listOf(.5f, .75f, 1f, 1.25f, 1.5f, 1.75f, 2f, 2.5f, 3f)
  private val settings = listOf("Captions", "Quality", "Speed", "Sleep")
  private fun preview(right: Boolean = false) =
    GlassLevelBack<List<*>>(speeds, 87f, settings, 23f, right)

  @Test fun bothEdgesRevealTheParentAtTheSameSeamEvenWhenReversing() {
    for (right in listOf(false, true)) {
      val back = preview(right)
      for (progress in listOf(0f, .15f, .73f, .22f, 1f)) {
        back.drag(progress)
        back.advance(.25f)
        val width = 326f
        val child = back.childOffset(width)
        val parent = back.parentOffset(width)
        assertEquals(progress, back.progress, .0001f)
        assertEquals((if (right) -1 else 1) * width * progress, child, .001f)
        assertEquals(width, abs(parent - child), .001f)
        assertFalse(back.moving)
      }
    }
  }

  @Test fun cancellationFromTheFarEdgeRestoresTheExactScrolledSubmenu() {
    val back = preview()
    back.drag(1f)
    assertSame(speeds, back.finish(false, GlassMotion.RowsRevealSpring))
    assertEquals(1f, back.progress, 0f)
    assertTrue(back.moving)
    back.advance(1f / 60f)
    assertTrue(back.progress in 0.01f..0.99f)
    repeat(90) { back.advance(1f / 60f) }
    assertFalse(back.moving)
    assertEquals(0f, back.childOffset(280f), 0f)
    assertEquals(87f, back.submenuScroll, 0f)
  }

  @Test fun systemCommitNearTheStartContinuesWithoutAnExtraThresholdOrJump() {
    val back = preview(true)
    back.drag(.04f)
    val before = back.parentOffset(336f)
    assertSame(settings, back.finish(true, GlassMotion.RowsRevealSpring))
    assertEquals(before, back.parentOffset(336f), 0f)
    repeat(120) {
      val previous = back.progress
      back.advance(1f / 120f)
      assertTrue(back.progress >= previous)
    }
    assertFalse(back.moving)
    assertEquals(0f, back.parentOffset(336f), 0f)
    assertEquals(23f, back.parentScroll, 0f)
  }

  @Test fun theTwoFittedMenusStayBetweenTheInsetsWithNineSpeedsInLandscape() {
    val back = preview()
    val safe = GlassMenuRange(12f, 387f, 8f)
    val menuHeight = settings.size * 42f + 20f
    val speedsHeight = (speeds.size + 1) * 42f + 20f
    assertTrue(speedsHeight > safe.size)
    val childTop = safe.fit(0f, safe.size)
    val parentTop = safe.fit(344f - menuHeight, menuHeight)
    for (i in 0..100) {
      back.drag(i / 100f)
      val top = back.between(childTop, parentTop)
      val bottom = back.between(childTop + safe.size, parentTop + menuHeight)
      assertTrue(top >= 20f && bottom <= 379f && top < bottom)
    }
  }

  @Test fun invalidFramesNeverInvertThePanelsAndZeroMotionSettlesInOneFrame() {
    val back = preview()
    back.drag(-1f)
    assertEquals(0f, back.progress, 0f)
    back.drag(.5f)
    back.drag(Float.NaN)
    back.drag(Float.POSITIVE_INFINITY)
    assertEquals(.5f, back.progress, 0f)
    back.drag(1.2f)
    assertEquals(1f, back.progress, 0f)
    back.finish(false, GlassMotion.RowsRevealSpring)
    back.advance(10f)
    assertFalse(back.moving)
    assertEquals(0f, back.progress, 0f)
  }
}
