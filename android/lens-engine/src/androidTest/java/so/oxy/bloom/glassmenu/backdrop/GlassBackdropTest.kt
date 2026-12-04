package so.oxy.bloom.glassmenu.backdrop

import android.content.Intent
import android.graphics.Color
import android.graphics.Rect
import android.os.SystemClock
import android.view.View
import android.widget.FrameLayout
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.glassmenu.presentation.MatchedSheetTestActivity

@SdkSuppress(minSdkVersion = 33)
@RunWith(AndroidJUnit4::class)
class GlassBackdropTest {
  @Test fun lastConsumerReleasesWindowCaptureAndItsColourProvider() {
    val context = InstrumentationRegistry.getInstrumentation().context
    val intent = Intent(context, MatchedSheetTestActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    ActivityScenario.launch<MatchedSheetTestActivity>(intent).use { scenario ->
      scenario.onActivity { activity ->
        val root = FrameLayout(activity).apply { layout(0, 0, 80, 80) }
        val first = View(activity)
        val second = View(activity)
        val page = GlassBackdrop.forRoot(root)
        var detached = false
        page.register(first) { Color.BLACK }
        page.register(second) { check(!detached); Color.WHITE }
        page.onPreDraw()
        page.unregister(second)
        detached = true
        page.onPreDraw()
        assertTrue(page.node.hasDisplayList())
        page.unregister(first)
        assertFalse(page.node.hasDisplayList())
        page.register(first) { Color.RED }
        page.onPreDraw()
        assertTrue(page.node.hasDisplayList())
        page.unregister(first)
      }
    }
  }

  @Test fun movingAndRedrawingDistantViewsLeaveOtherGlassRegionsStill() {
    val instrumentation = InstrumentationRegistry.getInstrumentation()
    val intent = Intent(instrumentation.context, MatchedSheetTestActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    ActivityScenario.launch<MatchedSheetTestActivity>(intent).use { scenario ->
      lateinit var root: FrameLayout
      lateinit var left: View
      lateinit var right: View
      lateinit var page: GlassBackdrop
      lateinit var lens: GlassLens
      lateinit var consumer: View
      scenario.onActivity { activity ->
        root = FrameLayout(activity)
        activity.setContentView(root)
        fun tile(x: Int, color: Int) = View(activity).also {
          it.setBackgroundColor(color)
          root.addView(it, FrameLayout.LayoutParams(48, 48).apply { leftMargin = x; topMargin = 100 })
        }
        left = tile(10, Color.RED)
        right = tile(500, Color.BLUE)
        consumer = View(activity)
        page = GlassBackdrop.forRoot(root)
        page.register(consumer) { Color.BLACK }
        lens = page.lens()
      }
      fun draw(change: () -> Unit) {
        val done = CountDownLatch(1)
        scenario.onActivity {
          root.viewTreeObserver.registerFrameCommitCallback { done.countDown() }
          change()
          root.invalidate()
        }
        assertTrue(done.await(3, TimeUnit.SECONDS))
      }
      try {
        draw { left.invalidate(); right.invalidate() }
        // The initial window-wide recording predates the lens's still interval.
        SystemClock.sleep(GlassLens.StillAfterMs + 50)
        fun lastAt(x: Int): Long = page.lastChangeIn(Rect(x, 110, x + 2, 112), SystemClock.uptimeMillis())
        var untouched = 0L
        scenario.onActivity { untouched = lastAt(270) }
        val changed = SystemClock.uptimeMillis()
        draw { left.invalidate(); right.invalidate() }
        scenario.onActivity {
          assertTrue("Left region was updated", lastAt(32) >= changed)
          assertTrue("Right region was updated", lastAt(522) >= changed)
          assertTrue("The space between two changes stayed still", lastAt(270) <= untouched)
        }
        val moved = SystemClock.uptimeMillis()
        draw { left.translationX = 130f; left.invalidate() }
        scenario.onActivity {
          assertTrue("Old pixels cleared", lastAt(32) >= moved)
          assertTrue("New position repainted", lastAt(162) >= moved)
          assertTrue("Another surface stayed still while a sibling moved", lastAt(270) <= untouched)
        }
      } finally {
        scenario.onActivity { lens.release(); page.unregister(consumer) }
      }
    }
  }
}
