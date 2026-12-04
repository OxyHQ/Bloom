package so.oxy.bloom

import android.content.Context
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
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RecordingMeterTest {
  private val context: Context get() = RuntimeEnvironment.getApplication()

  @Test fun compiledBandsHaveTheSameWidthsGapsAndRestingHeights() {
    val art = checkNotNull(context.getDrawable(R.drawable.bloom_recording_meter))
    val pixels = Bitmap.createBitmap(175, 150, Bitmap.Config.ARGB_8888)
    art.setBounds(0, 0, pixels.width, pixels.height)
    art.draw(Canvas(pixels))
    val heights = listOf(12, 62, 112, 162).map { x ->
      (0 until pixels.height).count { y -> Color.alpha(pixels.getPixel(x, y)) >= 128 }
    }
    listOf(56, 105, 77, 98).zip(heights).forEach { (expected, actual) ->
      assertEquals(expected.toDouble(), actual.toDouble(), 1.0)
    }
    for (x in listOf(37, 87, 137)) assertEquals(0, Color.alpha(pixels.getPixel(x, 75)))
  }

  @Test fun recordingOnlyRunsWhileVisibleAndNeverAcquiresAccessibilityFocus() {
    val meter = RecordingMeter(context)
    assertEquals(View.IMPORTANT_FOR_ACCESSIBILITY_NO, meter.importantForAccessibility)
    meter.setRecording(true)
    assertFalse(meter.drawable is AnimatedVectorDrawable)
    meter.onVisibilityAggregated(true)
    assertTrue(meter.drawable is AnimatedVectorDrawable)
    val drawing = meter.drawable
    meter.setRecording(true)
    assertSame(drawing, meter.drawable)
    meter.onVisibilityAggregated(false)
    assertFalse(meter.drawable is AnimatedVectorDrawable)
    meter.onVisibilityAggregated(true)
    assertTrue(meter.drawable is AnimatedVectorDrawable)
    meter.setRecording(false)
    assertFalse(meter.drawable is AnimatedVectorDrawable)
  }
}
