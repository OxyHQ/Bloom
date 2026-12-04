package so.oxy.bloom.glassmenu.backdrop

import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.os.SystemClock
import android.view.View
import android.widget.FrameLayout
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.glassmenu.presentation.MatchedSheetTestActivity
import so.oxy.bloom.glassmenu.render.GlassRenderer
import so.oxy.bloom.glassmenu.render.GlassSurfaceState

@RunWith(AndroidJUnit4::class)
@SdkSuppress(minSdkVersion = 33)
class SiblingLensBackdropTest {
  private class Plate(context: Context) : View(context) {
    val glass = GlassRenderer(1f, 2f)
    val state = GlassSurfaceState()
    var sample: SiblingLensBackdrop? = null
    val region = Rect()
    var paints = 0
    override fun onDraw(canvas: Canvas) {
      super.onDraw(canvas)
      region.set(0, 0, width, height)
      state.incoming.set(0f, 0f, width.toFloat(), height.toFloat())
      state.captureBounds.set(state.incoming)
      state.radiusX = 12f
      state.radiusY = 12f
      glass.prepare(state)
      val pixels = sample?.sample(region, Color.BLACK)
      if (pixels != null) glass.drawGlass(canvas, pixels, state, region)
      paints++
    }
  }

  @Test fun liveSiblingFeedsGlassUnderLaterControlsAndRejectsItsOwnTree() {
    val ins = InstrumentationRegistry.getInstrumentation()
    val intent = Intent(ins.context, MatchedSheetTestActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    ActivityScenario.launch<MatchedSheetTestActivity>(intent).use { scene ->
      lateinit var plate: Plate
      lateinit var tile: View
      lateinit var root: FrameLayout
      lateinit var sceneTile: View
      lateinit var changing: FrameLayout
      scene.onActivity { activity ->
        root = FrameLayout(activity).apply { id = View.generateViewId() }
        activity.setContentView(root)
        val scene = FrameLayout(activity).apply { id = View.generateViewId() }
        root.addView(scene, FrameLayout.LayoutParams(400, 200))
        sceneTile = View(activity).apply { setBackgroundColor(Color.RED) }
        scene.addView(sceneTile, FrameLayout.LayoutParams(400, 200))
        changing = FrameLayout(activity).apply { id = View.generateViewId() }
        root.addView(changing, FrameLayout.LayoutParams(400, 200))
        tile = View(activity)
        changing.addView(tile, FrameLayout.LayoutParams(400, 200))
        val secondTile = View(activity).apply { setBackgroundColor(Color.RED) }
        changing.addView(secondTile, FrameLayout.LayoutParams(80, 200).apply { leftMargin = 220 })
        // Opaque chrome intervenes, so seeing red or green is only possible through the real lens.
        root.addView(View(activity).apply { setBackgroundColor(Color.BLACK) }, FrameLayout.LayoutParams(400, 200))
        plate = Plate(activity)
        root.addView(plate, FrameLayout.LayoutParams(128, 84).apply { leftMargin = 80; topMargin = 40 })
        plate.sample = SiblingLensBackdrop(plate, changing.id, plate::invalidate, scene.id)
        val control = View(activity).apply { setBackgroundColor(Color.BLUE) }
        root.addView(control, FrameLayout.LayoutParams(18, 18).apply { leftMargin = 135; topMargin = 68 })
      }
      fun waitForColor(red: Boolean) {
        val until = SystemClock.uptimeMillis() + 5000
        do {
          val at = IntArray(2)
          ins.runOnMainSync { plate.getLocationOnScreen(at) }
          val frame = ins.uiAutomation.takeScreenshot()
          if (frame != null) {
            val glass = frame.getPixel(at[0] + 42, at[1] + 41)
            val ink = frame.getPixel(at[0] + 62, at[1] + 36)
            frame.recycle()
            val dominant = if (red) Color.red(glass) - Color.green(glass) else Color.green(glass) - Color.red(glass)
            if (dominant > 45 && Color.blue(ink) - Color.red(ink) > 150) return
          }
          SystemClock.sleep(50)
        } while (SystemClock.uptimeMillis() < until)
        fail("The sibling's current pixels and foreground control must both be visible")
      }
      waitForColor(true)
      var drawsAtRest = 0
      scene.onActivity { drawsAtRest = plate.paints }
      SystemClock.sleep(330)
      scene.onActivity {
        assertEquals(drawsAtRest, plate.paints)
        sceneTile.setBackgroundColor(Color.GREEN)
      }
      waitForColor(false)
      scene.onActivity { tile.setBackgroundColor(Color.RED) }
      waitForColor(true)
      scene.onActivity { tile.setBackgroundColor(Color.GREEN) }
      waitForColor(false)
      // The scene moves under fixed chrome (a collapsing header or horizontally scrolled pane).
      // The same local sample now falls within the second red tile.
      scene.onActivity { changing.translationX = -115f }
      waitForColor(true)
      scene.onActivity {
        plate.sample!!.release()
        val self = SiblingLensBackdrop(plate, root.id, plate::invalidate)
        assertNull(self.sample(plate.region, Color.BLACK))
        self.release()
        plate.sample = null
        plate.glass.release()
      }
    }
  }
}
