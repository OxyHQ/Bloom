package so.oxy.bloom.glassmenu.overlay

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GlassMenuRangeTest {
  @Test fun nestedPanelMovesOnlyEnoughToClearTheGestureBar() {
    val range = GlassMenuRange(121f, 2337f, 21f)
    assertTrue(range.opensAbove(2184f, 2312f, 560f))
    val top = range.fit(1890f, 1319f)
    assertEquals(997f, top, .01f)
    assertEquals(2316f, top + 1319f, .01f)
    assertEquals(200f, range.fit(200f, 1319f), .01f)
  }

  @Test fun rootChoosesTheSideWithRoomForItsMeasuredHeight() {
    val range = GlassMenuRange(40f, 760f, 8f)
    assertFalse(range.opensAbove(54f, 108f, 360f))
    assertFalse(range.opensAbove(348f, 402f, 240f))
    assertTrue(range.opensAbove(412f, 466f, 400f))
    assertEquals(48f, range.fit(-12f, 360f), .01f)
  }

  @Test fun longMenusCanUseAllTheSpaceBetweenTheInsetsAndThenScroll() {
    val range = GlassMenuRange(24f, 311f, 8f)
    assertEquals(271f, range.size, .01f)
    assertEquals(32f, range.fit(238f, range.size), .01f)
    assertEquals(32f, range.fit(238f, 502f), .01f)
  }

  @Test fun asymmetricCutoutAndNarrowSplitViewKeepPositiveSpace() {
    val range = GlassMenuRange(70f, 810f, 16f)
    assertEquals(86f, range.fit(0f, 240f), .01f)
    assertEquals(554f, range.fit(718f, 240f), .01f)
    val tiny = GlassMenuRange(8f, 23f, 16f)
    assertEquals(1f, tiny.size, .01f)
    assertEquals(15f, tiny.fit(0f, 1f), .01f)
  }
}
