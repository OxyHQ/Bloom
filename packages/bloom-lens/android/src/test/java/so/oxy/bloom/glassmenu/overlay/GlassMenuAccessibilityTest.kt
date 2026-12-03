package so.oxy.bloom.glassmenu.overlay

import android.app.Activity
import android.graphics.Rect
import android.view.KeyEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.*
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import so.oxy.bloom.glassmenu.GlassMenuAndroidView
import so.oxy.bloom.glassmenu.records.GlassMenuConfigRecord
import so.oxy.bloom.glassmenu.records.GlassMenuItemRecord
import so.oxy.bloom.glassmenu.records.GlassTriggerConfigRecord
import so.oxy.bloom.glassmenu.render.GlassRenderer

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class GlassMenuAccessibilityTest {
  private fun item(title: String, children: List<GlassMenuItemRecord>? = null): GlassMenuItemRecord {
    val item = mock(GlassMenuItemRecord::class.java)
    `when`(item.id).thenReturn(title)
    `when`(item.title).thenReturn(title)
    `when`(item.items).thenReturn(children)
    `when`(item.actions).thenReturn(null)
    return item
  }

  @Test fun submenuUsesItsOwnNodesAndBackReturnsToTheParent() {
    val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
    val root = FrameLayout(activity)
    activity.setContentView(root)
    val overlay = GlassMenuOverlay.obtain(root)
    root.addView(overlay)
    overlay.layout(0, 0, 800, 1200)
    val anchor = mock(GlassMenuAndroidView::class.java)
    val action = item("Show panel")
    `when`(action.keepOpen).thenReturn(true)
    val disabled = item("Disabled")
    `when`(disabled.disabled).thenReturn(true)
    val sub = item("Conversation", listOf(action, disabled))
    val rootItems = listOf(item("Start a group"), sub)
    val renderer = mock(GlassRenderer::class.java)
    `when`(anchor.items).thenReturn(rootItems)
    `when`(anchor.config).thenReturn(GlassMenuConfigRecord())
    `when`(anchor.triggerConfig).thenReturn(GlassTriggerConfigRecord())
    `when`(anchor.newRenderer(anyFloat())).thenReturn(renderer)
    `when`(anchor.menuWidth).thenReturn(null)
    `when`(anchor.width).thenReturn(42)
    `when`(anchor.height).thenReturn(42)

    overlay.open(anchor, null)
    val session = requireNotNull(overlay.menuSession)
    val nodes = requireNotNull(overlay.accessibilityNodeProvider)
    fun settle() { repeat(160) { session.tick(1f / 60f) } }
    fun id(title: String) = session.virtualId(session.accessibleRows().single { it.item.title == title })
    fun click(id: Int) = nodes.performAction(id, AccessibilityNodeInfo.ACTION_CLICK, null)
    fun pressBack() {
      assertTrue(overlay.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_BACK)))
      assertTrue(overlay.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_BACK)))
      settle()
    }
    settle()
    val parentId = id("Conversation")
    assertTrue(click(parentId))
    settle()
    assertEquals(listOf("Conversation", "Show panel", "Disabled"), session.accessibleRows().map { it.item.title })
    assertFalse(click(parentId))
    val actionId = id("Show panel")
    val actionNode = requireNotNull(nodes.createAccessibilityNodeInfo(actionId))
    assertEquals("Show panel", actionNode.text)
    val bounds = Rect()
    @Suppress("DEPRECATION")
    actionNode.getBoundsInParent(bounds)
    assertFalse("Expected visible native row bounds, got $bounds", bounds.isEmpty)
    assertSame(action, session.accessibleRowAt(bounds.exactCenterX(), bounds.exactCenterY())?.item)
    assertTrue(click(actionId))
    verify(anchor).notifySelect(action, 1)
    assertFalse(click(id("Disabled")))

    pressBack()
    assertTrue(session.expanded)
    assertEquals(parentId, id("Conversation"))
    assertFalse(click(actionId))
    assertTrue(click(parentId))
    settle()
    assertFalse(click(actionId))
    session.backGestureStart()
    session.backGestureProgress(.6f)
    session.backGestureCancel()
    settle()
    assertTrue(id("Show panel") >= 0)
    session.backGestureStart()
    session.backGestureProgress(.7f)
    assertTrue(session.backGestureInvoke())
    settle()
    assertEquals(parentId, id("Conversation"))

    assertTrue(click(parentId))
    settle()
    assertTrue(click(id("Conversation"))) // The submenu's back row.
    settle()
    verify(anchor, never()).notifyOpenChange(false)
    pressBack()
    verify(anchor).notifyOpenChange(false)
    assertFalse(session.expanded)
  }
}
