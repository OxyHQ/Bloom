package so.oxy.bloom.glassmenu.presentation

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.widget.FrameLayout
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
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
