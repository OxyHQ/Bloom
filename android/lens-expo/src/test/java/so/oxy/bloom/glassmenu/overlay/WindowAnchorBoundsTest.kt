package so.oxy.bloom.glassmenu.overlay

import android.app.Activity
import android.graphics.Rect
import android.view.View
import android.view.View.MeasureSpec
import android.view.ViewGroup
import android.widget.FrameLayout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class WindowAnchorBoundsTest {
  @Test fun honorsSheetClippingBeforeDetachmentAndReacquiresTheAnchorOnReopen() {
    val activity = Robolectric.buildActivity(Activity::class.java).setup().visible().get()
    val content = FrameLayout(activity)
    val sheet = FrameLayout(activity)
    // Drive window visibility independently of the JVM window manager. Layout, clipping,
    // transforms and attachment below use the framework views.
    val anchor = object : View(activity) {
      var ownerVisibility = VISIBLE
      override fun getWindowVisibility() = ownerVisibility
    }
    activity.setContentView(content)
    content.addView(sheet, FrameLayout.LayoutParams(200, 160))
    sheet.addView(anchor)
    val root = sheet.rootView as ViewGroup
    root.measure(
      MeasureSpec.makeMeasureSpec(600, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(800, MeasureSpec.EXACTLY),
    )
    root.layout(0, 0, 600, 800)
    anchor.layout(10, 10, 90, 70)
    val region = WindowAnchorBounds(root, root)

    assertTrue(region.measure(anchor, 0))
    val original = Rect(region.rect)
    anchor.translationY = 120f
    assertTrue(region.measure(anchor, 0))
    assertEquals(30, region.rect.height())
    anchor.translationY = 190f
    assertTrue(anchor.isAttachedToWindow)
    assertTrue(anchor.isShown)
    assertFalse(region.measure(anchor, 0))
    assertTrue(region.rect.isEmpty)
    anchor.translationY = 0f
    assertTrue(region.measure(anchor, 0))
    assertEquals(original, region.rect)
    anchor.ownerVisibility = View.GONE
    assertFalse(region.measure(anchor, 0))
    anchor.ownerVisibility = View.VISIBLE
    sheet.visibility = View.INVISIBLE
    assertFalse(region.measure(anchor, 0))
    sheet.visibility = View.VISIBLE
    sheet.removeView(anchor)
    assertFalse(region.measure(anchor, 0))
  }
}
