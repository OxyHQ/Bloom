package so.oxy.bloom.glassmenu.render

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.graphics.RenderNode
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
@SdkSuppress(minSdkVersion = 34)
class UniformGlassTest {
  private val area = Rect(0, 0, 220, 104)

  @Test fun localBackingMatchesSampledGlassAtRestAndWhilePressed() {
    val instrument = InstrumentationRegistry.getInstrumentation()
    val renderer = GlassRenderer(1f, 2f)
    val state = GlassSurfaceState().apply {
      incoming.set(18f, 16f, 200f, 80f)
      captureBounds.set(incoming)
      radiusX = 31f
      radiusY = 29f
    }
    val backing = RenderNode("test.uniform").apply { setPosition(area) }
    fun capture(color: Int, direct: Boolean): Bitmap {
      val done = CountDownLatch(1)
      lateinit var raster: Bitmap
      lateinit var target: GlassStill
      instrument.runOnMainSync {
        target = GlassStill(area.width(), area.height()) { bitmap ->
          raster = bitmap.copy(Bitmap.Config.ARGB_8888, false)
          done.countDown()
        }
        backing.beginRecording(area.width(), area.height()).drawColor(color)
        backing.endRecording()
        target.render { canvas ->
          canvas.drawColor(Color.rgb(73, 81, 65))
          renderer.prepare(state)
          if (direct) renderer.drawOnColor(canvas, color, state, area)
          else renderer.drawGlass(canvas, backing, state, area)
        }
      }
      assertTrue(done.await(10, TimeUnit.SECONDS))
      instrument.runOnMainSync { target.release() }
      return raster
    }
    try {
      for (color in listOf(Color.rgb(36, 58, 107), Color.rgb(240, 228, 215), 0, 0x882e5c11.toInt(), 0x01581bca, 0x06784039)) {
        state.dark = color != Color.rgb(240, 228, 215)
        for (pressed in listOf(false, true)) {
          state.pressX = 64f
          state.pressY = 42f
          state.pressRadius = 28f
          state.poolGain = if (pressed) .19f else 0f
          state.physicalCorners = if (pressed) listOf(24f, 6f, 28f, 14f) else null
          val old = capture(color, false)
          val next = capture(color, true)
          var maximum = 0
          var changed = 0
          for (y in 0 until area.height()) for (x in 0 until area.width()) {
            val a = old.getPixel(x, y)
            val b = next.getPixel(x, y)
            val delta = maxOf(abs(Color.red(a) - Color.red(b)), abs(Color.green(a) - Color.green(b)),
              abs(Color.blue(a) - Color.blue(b)))
            maximum = maxOf(maximum, delta)
            if (delta != 0) changed++
          }
          assertTrue("no painted surface", next.getPixel(90, 48) != next.getPixel(0, 0))
          android.util.Log.i("BloomGlassPixels", "color=$color pressed=$pressed max=$maximum changed=$changed")
          assertTrue("color=$color pressed=$pressed max=$maximum changed=$changed", maximum <= 2)
          old.recycle()
          next.recycle()
        }
      }
    } finally {
      instrument.runOnMainSync { renderer.release(); backing.discardDisplayList() }
    }
  }
}
