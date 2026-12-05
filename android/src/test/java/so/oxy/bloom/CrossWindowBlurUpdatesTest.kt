package so.oxy.bloom

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.os.Looper
import android.view.View
import android.widget.FrameLayout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CrossWindowBlurUpdatesTest {
  private class Paint(context: Context) : View(context) {
    var requests = 0
    override fun postInvalidateOnAnimation() { requests++ }
  }

  @Test fun forwardsOnlyAcrossWindowsWhileVisibleAndConnected() {
    val host = Robolectric.buildActivity(Activity::class.java).setup().get()
    val source = FrameLayout(host)
    host.setContentView(source)
    // Robolectric attaches Dialog to its own view root but reports its window
    // GONE. Supply a visible window while exercising the actual listener.
    val group = object : FrameLayout(host) {
      override fun getWindowVisibility() = View.VISIBLE
    }
    val paint = Paint(host).apply { setWillNotDraw(false) }
    group.addView(FrameLayout(host).also { it.addView(paint) })
    val dialog = Dialog(host).apply { setContentView(group); show() }
    shadowOf(Looper.getMainLooper()).idle()
    try {
      assertTrue("source attached", source.isAttachedToWindow)
      assertTrue("dialog attached", group.isAttachedToWindow)
      assertTrue("different windows", group.rootView !== source.rootView)
      assertTrue("dialog shown", group.isShown)
      assertEquals("window visibility", View.VISIBLE, group.windowVisibility)
      val sync = CrossWindowBlurUpdates(group)
      paint.requests = 0
      sync.bind(group)
      group.viewTreeObserver.dispatchOnDraw()
      assertEquals(0, paint.requests)
      sync.bind(source)
      sync.bind(source)
      assertEquals(0, paint.requests)
      source.viewTreeObserver.dispatchOnDraw()
      assertEquals(1, paint.requests)
      group.visibility = View.INVISIBLE
      source.viewTreeObserver.dispatchOnDraw()
      assertEquals(1, paint.requests)
      group.visibility = View.VISIBLE
      sync.disconnect()
      source.viewTreeObserver.dispatchOnDraw()
      assertEquals(1, paint.requests)
      sync.bind(source)
      source.viewTreeObserver.dispatchOnDraw()
      assertEquals(2, paint.requests)
      sync.disconnect()
    } finally { dialog.dismiss() }
  }
}
