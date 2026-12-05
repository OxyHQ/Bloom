package so.oxy.bloom

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.AnimatedVectorDrawable
import android.view.View
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "mdpi")
class TypingWaveTest {
  @Test fun restInkIsSolidForOddAndEvenDiametersAndLeavesTheGapsClear() {
    for ((dot, width) in listOf(10 to 40, 5 to 21)) {
      val height = 22
      val view = TypingWave(RuntimeEnvironment.getApplication())
      view.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY))
      view.layout(0, 0, width, height)
      view.setDiameter(dot.toFloat())
      view.setInk(Color.argb(160, 210, 20, 30))
      val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      view.draw(Canvas(bitmap))
      for (x in listOf(dot / 2, width / 2, width - 1 - dot / 2))
        assertEquals(160, Color.alpha(bitmap.getPixel(x, height / 2)))
      assertEquals(0, Color.alpha(bitmap.getPixel(dot + 1, height / 2)))
    }
  }

  @Test fun reducedMotionOrHiddenViewsReleaseThePlatformAnimation() {
    val view = TypingWave(RuntimeEnvironment.getApplication())
    view.setRunning(true)
    assertFalse(view.artwork is AnimatedVectorDrawable)
    view.onVisibilityAggregated(true)
    val animated = view.artwork as AnimatedVectorDrawable
    view.setRunning(true)
    assertSame(animated, view.artwork)
    view.setRunning(false)
    assertFalse(view.artwork is AnimatedVectorDrawable)
    assertNull(animated.callback)
    view.setRunning(true)
    view.onVisibilityAggregated(false)
    assertFalse(view.artwork is AnimatedVectorDrawable)
  }
}
