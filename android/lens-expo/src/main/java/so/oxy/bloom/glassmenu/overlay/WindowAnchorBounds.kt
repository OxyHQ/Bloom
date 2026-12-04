package so.oxy.bloom.glassmenu.overlay

import android.graphics.Rect
import android.view.View
import android.view.ViewGroup

/** The anchor's drawable region, including a lens's rim, clipped by its own layout ancestors. */
internal class WindowAnchorBounds(private val root: ViewGroup, private val overlay: View) {
  val rect = Rect()
  private val position = IntArray(2)

  fun measure(anchor: View, margin: Int): Boolean {
    rect.setEmpty()
    if (anchor.rootView !== root || !anchor.isAttachedToWindow || !anchor.isShown ||
      anchor.windowVisibility != View.VISIBLE || anchor.width <= 0 || anchor.height <= 0) return false
    rect.set(-margin, -margin, anchor.width + margin, anchor.height + margin)
    if (anchor.parent?.getChildVisibleRect(anchor, rect, null) != true) {
      rect.setEmpty()
      return false
    }
    // Resting controls share the window, whose decor can inset the overlay. A promoted menu
    // only checks that its anchor is visible in the owning window, so it asks for no margin.
    if (margin != 0) {
      overlay.getLocationInWindow(position)
      val x = position[0]
      val y = position[1]
      root.getLocationInWindow(position)
      rect.offset(position[0] - x, position[1] - y)
    }
    return true
  }
}
