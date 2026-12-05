package so.oxy.bloom.glassmenu.presentation

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.os.Bundle
import android.view.View
import android.view.ViewTreeObserver
import android.widget.FrameLayout
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertFalse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

class MatchedSheetTestActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContentView(FrameLayout(this))
  }
}

@SdkSuppress(minSdkVersion = 33)
@RunWith(AndroidJUnit4::class)
class GlassMatchedSheetViewTest {
  @Test fun capturedOriginKeepsItsExteriorPaintUntilItFadesWithTheSource() {
    val context = InstrumentationRegistry.getInstrumentation().context
    val intent = Intent(context, MatchedSheetTestActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    ActivityScenario.launch<MatchedSheetTestActivity>(intent).use { scenario ->
      lateinit var source: FrameLayout
      lateinit var sheet: View
      lateinit var overlay: GlassMatchedSheetView
      val open = CountDownLatch(1)
      val point = IntArray(2)
      scenario.onActivity { activity ->
        val root = FrameLayout(activity).apply { setBackgroundColor(Color.BLACK); clipChildren = false }
        activity.setContentView(root)
        source = FrameLayout(activity).apply { clipChildren = false }
        // Like an authored button light, the child is larger than its logical origin.
        source.addView(View(activity).apply { setBackgroundColor(Color.MAGENTA) },
          FrameLayout.LayoutParams(144, 88).apply { leftMargin = -12; topMargin = -12 })
        source.addView(View(activity).apply { setBackgroundColor(Color.RED) }, FrameLayout.LayoutParams(120, 64))
        // A square of ink has the same raster bounds as a square letter/counter.
        source.addView(View(activity).apply { setBackgroundColor(Color.GREEN) },
          FrameLayout.LayoutParams(26, 26).apply { leftMargin = 47; topMargin = 19 })
        root.addView(source, FrameLayout.LayoutParams(120, 64).apply { leftMargin = 70; topMargin = 130 })
        sheet = View(activity).apply { setBackgroundColor(Color.BLUE); alpha = 0f }
        root.addView(sheet, FrameLayout.LayoutParams(250, 320).apply { leftMargin = 130; topMargin = 330 })
        overlay = GlassMatchedSheetView(activity)
        root.addView(overlay)
      }

      fun sample(x: Int = 60, y: Int = -7): Int {
        val ready = CountDownLatch(1)
        val image = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
        var status = -1
        scenario.onActivity { activity ->
          source.getLocationInWindow(point)
          val left = point[0] + x
          val top = point[1] + y
          PixelCopy.request(activity.window, Rect(left, top, left + 1, top + 1), image,
            { result -> status = result; ready.countDown() }, Handler(Looper.getMainLooper()))
        }
        assertTrue(ready.await(3, TimeUnit.SECONDS))
        assertEquals(PixelCopy.SUCCESS, status)
        return image.getPixel(0, 0).also { image.recycle() }
      }
      fun isLight(color: Int) = Color.red(color) > 180 && Color.blue(color) > 180 && Color.green(color) < 35
      fun awaitColor(message: String, x: Int = 60, y: Int = -7, check: (Int) -> Boolean) {
        val until = android.os.SystemClock.elapsedRealtime() + 2000
        var color: Int
        do {
          color = sample(x, y)
          if (check(color)) return
          Thread.sleep(20)
        } while (android.os.SystemClock.elapsedRealtime() < until)
        assertTrue("$message: pixel was ${Integer.toHexString(color)}", check(color))
      }
      awaitColor("Live control paints seven pixels outside the logical button", check = ::isLight)
      // The presenting window can acquire and measure the sheet before its first buffer.
      // Hold just drawing for two frames: the live source must still own those pixels.
      val pendingFrame = CountDownLatch(1)
      val captured = CountDownLatch(1)
      var unpaintedAlpha = Float.NaN
      var coveredBeforeDraw = false
      val holdDrawing = ViewTreeObserver.OnPreDrawListener { false }
      scenario.onActivity {
        source.rootView.viewTreeObserver.addOnPreDrawListener(holdDrawing)
        overlay.onCaptured = { captured.countDown() }
        overlay.onSettled = { expanded -> if (expanded) open.countDown() }
        overlay.setEndpoints(source, sheet)
        overlay.prepare()
        Handler(Looper.getMainLooper()).postDelayed({
          unpaintedAlpha = source.transitionAlpha
          coveredBeforeDraw = captured.count == 0L
          source.rootView.viewTreeObserver.removeOnPreDrawListener(holdDrawing)
          source.rootView.invalidate()
          pendingFrame.countDown()
        }, 140)
      }
      assertTrue(pendingFrame.await(4, TimeUnit.SECONDS))
      assertEquals("Live source stays visible while the replacement has no frame", 1f, unpaintedAlpha, .001f)
      assertFalse("No captured notification before the first optical draw", coveredBeforeDraw)
      assertTrue(captured.await(4, TimeUnit.SECONDS))
      assertTrue(open.await(10, TimeUnit.SECONDS))
      // The open sheet and backdrop must not leave the hidden author's halo at its starting position.
      awaitColor("Source disappeared after opening") { !isLight(it) }
      scenario.onActivity {
        overlay.beginBackProgress()
        overlay.updateBackProgress(1f)
        assertEquals(0f, source.transitionAlpha, .001f)
      }
      // With Back held at the collapsed pose only the shared transition is visible.
      awaitColor("The optical copy includes the original outer light", check = ::isLight)
      scenario.onActivity { overlay.updateBackProgress(.96f) }
      // At 4% of the span the contour is 8 px lower and its top rim has moved with it.
      awaitColor("An intermediate pose fades the same exterior paint", x = 65, y = 1) {
        Color.green(it) < 30 && Color.red(it) in 120..238 && Color.blue(it) in 120..238
      }
      awaitColor("No copy of the halo remains above the original button") { !isLight(it) }
      val glyphFrame = CountDownLatch(1)
      scenario.onActivity {
        source.rootView.viewTreeObserver.registerFrameCommitCallback { glyphFrame.countDown() }
        overlay.updateBackProgress(.93f)
      }
      assertTrue(glyphFrame.await(3, TimeUnit.SECONDS))
      val painted = CountDownLatch(1)
      val ink = Bitmap.createBitmap(220, 190, Bitmap.Config.ARGB_8888)
      var status = -1
      // Sample the delivered buffer: separate x/y scaling elongates even a square glyph.
      scenario.onActivity { activity ->
        source.getLocationInWindow(point)
        PixelCopy.request(activity.window, Rect(point[0] - 20, point[1] - 10, point[0] + 200, point[1] + 180),
          ink, { result -> status = result; painted.countDown() }, Handler(Looper.getMainLooper()))
      }
      assertTrue(painted.await(3, TimeUnit.SECONDS))
      assertEquals(PixelCopy.SUCCESS, status)
      var left = ink.width
      var right = -1
      var top = ink.height
      var bottom = -1
      for (y in 0 until ink.height) for (x in 0 until ink.width) {
        val pixel = ink.getPixel(x, y)
        if (Color.green(pixel) > Color.red(pixel) + 55 && Color.green(pixel) > Color.blue(pixel) + 55) {
          left = minOf(left, x); right = maxOf(right, x)
          top = minOf(top, y); bottom = maxOf(bottom, y)
        }
      }
      ink.recycle()
      val width = right - left + 1
      val height = bottom - top + 1
      assertTrue("Outgoing letter survives at a legible scale ($width x $height)", width in 25..32)
      assertTrue("The outgoing letter retains its aspect ratio ($width x $height)", kotlin.math.abs(width - height) <= 1)
      scenario.onActivity { overlay.updateBackProgress(0f) }
      awaitColor("The light fades with the source instead of remaining painted separately") { !isLight(it) }
      scenario.onActivity { overlay.cancelBackProgress() }
    }
  }

  @Test fun settlesAndRestoresTheActualEndpointsWhenTheOwnerDisappears() {
    val context = InstrumentationRegistry.getInstrumentation().context
    val intent = Intent(context, MatchedSheetTestActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    ActivityScenario.launch<MatchedSheetTestActivity>(intent).use { scenario ->
      val open = CountDownLatch(1)
      val cancel = CountDownLatch(1)
      val close = CountDownLatch(1)
      val interrupted = CountDownLatch(1)
      lateinit var source: View
      lateinit var sheet: View
      lateinit var overlay: GlassMatchedSheetView
      lateinit var root: FrameLayout
      scenario.onActivity { activity ->
        root = FrameLayout(activity)
        activity.setContentView(root)
        source = View(activity).apply { setBackgroundColor(Color.RED); transitionAlpha = .8f }
        sheet = View(activity).apply { setBackgroundColor(Color.BLUE); alpha = 0f }
        overlay = GlassMatchedSheetView(activity)
        root.addView(source, FrameLayout.LayoutParams(72, 48))
        root.addView(sheet, FrameLayout.LayoutParams(280, 300).apply { topMargin = 144 })
        root.addView(overlay)
        overlay.setEndpoints(source, sheet)
        overlay.onSettled = { expanded -> if (expanded) open.countDown() else close.countDown() }
        overlay.onUnavailable = { interrupted.countDown() }
        overlay.prepare()
      }
      assertTrue("Open animation settled", open.await(12, TimeUnit.SECONDS))
      scenario.onActivity {
        assertEquals(1f, sheet.alpha, 0f)
        assertEquals(0f, source.transitionAlpha, 0f)
        overlay.onSettled = { expanded -> if (expanded) cancel.countDown() else close.countDown() }
        overlay.beginBackProgress()
        overlay.updateBackProgress(.45f)
        assertEquals(0f, sheet.transitionAlpha, .001f)
        overlay.cancelBackProgress()
      }
      assertTrue("Cancelled gesture restores the sheet", cancel.await(12, TimeUnit.SECONDS))
      scenario.onActivity {
        assertEquals(1f, sheet.transitionAlpha, .001f)
        assertEquals(0f, source.transitionAlpha, .001f)
        overlay.beginBackProgress()
        overlay.updateBackProgress(.62f)
        overlay.commitBackProgress()
      }
      // A controlled host may wait for its owner to accept the system dismissal.
      assertTrue("The committed pose waits for the owner", !close.await(250, TimeUnit.MILLISECONDS))
      scenario.onActivity {
        assertEquals(0f, sheet.transitionAlpha, .001f)
        overlay.expanded = false
        overlay.prepare()
      }
      assertTrue("Close animation settled", close.await(12, TimeUnit.SECONDS))
      scenario.onActivity {
        assertEquals(.8f, source.transitionAlpha, .001f)
        // A new sheet can be replaced during capture, before its first animation frame.
        val replacement = View(it)
        root.addView(replacement, FrameLayout.LayoutParams(270, 310))
        overlay.expanded = true
        overlay.setEndpoints(source, replacement)
        overlay.onCaptured = { root.removeView(replacement) }
        overlay.prepare()
      }
      assertTrue("A disconnected endpoint releases the presentation", interrupted.await(12, TimeUnit.SECONDS))
      scenario.onActivity {
        assertEquals(.8f, source.transitionAlpha, .001f)
        root.removeView(overlay)
        assertEquals(.8f, source.transitionAlpha, .001f)
      }
    }
  }
}
