package so.oxy.bloom.glassmenu.backdrop

import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.RenderNode
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi

/**
 * The pixels below screen chrome, in the plate's local coordinates. A screen supplies a dedicated
 * sibling container; its children stay real RenderNodes shared with the normal window drawing.
 * The material never records a tree containing itself, the editor, or the window overlay.
 */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
class SiblingLensBackdrop(
  private val plate: View,
  private val targetId: Int,
  private val changed: () -> Unit,
) : ViewTreeObserver.OnPreDrawListener {
  private val node = RenderNode("BloomLens.sibling")
  private var source: ViewGroup? = null
  private var sourceContent: View? = null
  private val matrix = Matrix()
  private val next = Matrix()
  private val bounds = Rect()
  private var backing = 0
  private var width = 0
  private var height = 0
  private var dirty = true

  init { plate.viewTreeObserver.addOnPreDrawListener(this) }

  override fun onPreDraw(): Boolean {
    if (update()) changed()
    return true
  }

  private fun update(): Boolean {
    val root = plate.rootView
    val existing = source
    val candidate = if (existing != null && existing.rootView === root && existing.id == targetId) existing
      else root.findViewById<View>(targetId) as? ViewGroup
    val view = candidate?.takeIf {
      it.isAttachedToWindow && it.windowToken == plate.windowToken && it.isShown &&
        !contains(it, plate) && !contains(plate, it) && it.childCount > 0
    }
    val child = view?.getChildAt(0)
    if (view != null) {
      next.reset()
      view.transformMatrixToGlobal(next)
      plate.transformMatrixToLocal(next)
    }
    if (view === source && child === sourceContent &&
      (view == null || (next == matrix && width == view.width && height == view.height))) return false
    source = view
    sourceContent = child
    matrix.set(next)
    width = view?.width ?: 0
    height = view?.height ?: 0
    dirty = true
    return true
  }

  fun sample(area: Rect, fill: Int): RenderNode? {
    update()
    val view = source ?: return null
    if (area.isEmpty || width == 0 || height == 0) return null
    if (dirty || !node.hasDisplayList() || area != bounds || fill != backing) {
      bounds.set(area)
      backing = fill
      node.setPosition(area)
      val canvas = node.beginRecording(area.width(), area.height())
      try {
        canvas.drawColor(fill)
        canvas.translate(-area.left.toFloat(), -area.top.toFloat())
        canvas.concat(matrix)
        canvas.clipRect(0, 0, width, height)
        view.draw(canvas)
      } finally { node.endRecording() }
      dirty = false
    }
    return node
  }

  fun release() {
    if (plate.viewTreeObserver.isAlive) plate.viewTreeObserver.removeOnPreDrawListener(this)
    node.discardDisplayList()
    source = null
    sourceContent = null
  }

  private fun contains(parent: View, child: View): Boolean {
    var at: View? = child
    while (at != null) {
      if (at === parent) return true
      at = at.parent as? View
    }
    return false
  }
}
