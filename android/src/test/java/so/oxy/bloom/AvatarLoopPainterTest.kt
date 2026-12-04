package so.oxy.bloom

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.LooperMode
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AvatarLoopPainterTest {
  private fun frame(): AvatarLoopData {
    val box = AvatarPathData.parse("M10 20H20V30H10Z")
    val clip = AvatarPathData.parse("M10 20H15V30H10Z")
    return AvatarLoopData(1.0, 1, floatArrayOf(10f, 20f, 10f, 10f), listOf(
      AvatarLoopData.Track(Color.RED, .5f, null, 0f, floatArrayOf(1f), listOf(box), listOf(clip)),
    ))
  }

  @Test
  fun drawsWithTheSurfaceCropClipOpacityAndTransform() {
    val bitmap = Bitmap.createBitmap(24, 12, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.translate(2f, 1f)
    val startCount = canvas.saveCount
    AvatarLoopPainter(1f).draw(canvas, frame().toLoop(), 0, 20f, 10f)
    assertEquals(startCount, canvas.saveCount)
    // Inside the first half of a 10x10 viewBox centered horizontally in a 20x10 drawing box.
    assertEquals(Color.argb(128, 255, 0, 0), bitmap.getPixel(9, 5))
    assertEquals(Color.TRANSPARENT, bitmap.getPixel(5, 5))
    assertEquals(Color.TRANSPARENT, bitmap.getPixel(13, 5))
  }

  @Test
  @LooperMode(LooperMode.Mode.INSTRUMENTATION_TEST)
  fun aConcurrentDiskMissPreservesTheFirstSuppliedLoop() {
    val context = RuntimeEnvironment.getApplication()
    val key = "coldput"
    context.cacheDir.resolve("bloom-avatar-loops/" + key + ".loop").delete()
    var supplied: AvatarLoop? = null
    val completed = CountDownLatch(1)
    // Both requests originate in the same UI turn. Let its event loop deliver the disk miss
    // and subsequent cache write just as it does in the app, including cold graphics startup.
    InstrumentationRegistry.getInstrumentation().runOnMainSync {
      AvatarLoops.get(context, key) { }
      AvatarLoops.put(context, key, ::frame) { loop ->
        supplied = loop
        completed.countDown()
      }
    }
    assertTrue("The supplying host received its callback", completed.await(30, TimeUnit.SECONDS))
    assertNotNull(supplied)
  }
}
