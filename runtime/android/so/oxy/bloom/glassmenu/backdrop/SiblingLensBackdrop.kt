package so.oxy.bloom.glassmenu.backdrop

import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.RectF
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
@RequiresApi(Build.VERSION_CODES.S)
class SiblingLensBackdrop(
  private val plate: View,
  targetId: Int,
  private val changed: () -> Unit,
  underlayId: Int? = null,
) : ViewTreeObserver.OnPreDrawListener {
  private val node = RenderNode("BloomLens.sibling")
  private val content = Layer(targetId)
  private val underlay = underlayId?.takeIf { it != targetId }?.let(::Layer)
  private val bounds = Rect()
  private val extent = Rect()
  private val mapped = RectF()
  private val layerBounds = Rect()
  private var backing = 0
  private var dirty = true

  init { plate.viewTreeObserver.addOnPreDrawListener(this) }

  override fun onPreDraw(): Boolean {
    if (update()) changed()
    return true
  }

  private fun update(): Boolean {
    val sceneChanged = content.update()
    val underlayChanged = underlay?.update() == true
    if (sceneChanged || underlayChanged) dirty = true
    return sceneChanged || underlayChanged
  }

  private inner class Layer(private val id: Int) {
    var source: ViewGroup? = null
    private var child: View? = null
    private val matrix = Matrix()
    private val next = Matrix()
    private var readingRevision = 0
    private var width = 0
    private var height = 0

    fun update(): Boolean {
      val root = plate.rootView
      val previous = source
      val candidate = if (previous != null && previous.rootView === root && previous.id == id) previous
        else root.findViewById<View>(id) as? ViewGroup
      val view = candidate?.takeIf {
        it.isAttachedToWindow && it.windowToken == plate.windowToken && it.isShown &&
          !contains(it, plate) && !contains(plate, it) && it.childCount > 0
      }
      val first = view?.getChildAt(0)
      if (view != null) {
        next.reset()
        view.transformMatrixToGlobal(next)
        plate.transformMatrixToLocal(next)
      }
      val revision = (view as? ReadingContent)?.readingEdges?.revision ?: 0
      if (view === previous && first === child && readingRevision == revision &&
        (view == null || (next == matrix && width == view.width && height == view.height))) return false
      readingRevision = revision
      source = view
      child = first
      matrix.set(next)
      width = view?.width ?: 0
      height = view?.height ?: 0
      return true
    }

    fun includeBounds(result: Rect) {
      if (source == null) return
      mapped.set(0f, 0f, width.toFloat(), height.toFloat())
      matrix.mapRect(mapped)
      mapped.roundOut(layerBounds)
      result.union(layerBounds)
    }

    fun draw(canvas: android.graphics.Canvas) {
      val view = source ?: return
      val restore = canvas.save()
      canvas.concat(matrix)
      canvas.clipRect(0, 0, width, height)
      view.draw(canvas)
      canvas.restoreToCount(restore)
    }

    fun clear() {
      source = null
      child = null
    }
  }

  /** Crop the convolution's extra pixels to the scene extent. At a real edge CLAMP repeats it. */
  fun intersectSource(area: Rect): Boolean {
    update()
    extent.setEmpty()
    content.includeBounds(extent)
    underlay?.includeBounds(extent)
    return area.intersect(extent)
  }

  fun sample(area: Rect, fill: Int): RenderNode? {
    update()
    val foreground = content.source
    val behind = underlay?.source
    if (area.isEmpty || (foreground == null && behind == null)) return null
    if (dirty || !node.hasDisplayList() || area != bounds || fill != backing) {
      bounds.set(area)
      backing = fill
      node.setPosition(area)
      val canvas = node.beginRecording(area.width(), area.height())
      try {
        canvas.drawColor(fill)
        canvas.translate(-area.left.toFloat(), -area.top.toFloat())
        // A screen may float over an animated scene outside its scrolling content. Reuse both
        // siblings' display lists in order, in the same bounded node and the same optical pass.
        if (behind != null && (foreground == null ||
            (!contains(behind, foreground) && !contains(foreground, behind)))) underlay?.draw(canvas)
        content.draw(canvas)
      } finally { node.endRecording() }
      dirty = false
    }
    return node
  }

  fun release() {
    if (plate.viewTreeObserver.isAlive) plate.viewTreeObserver.removeOnPreDrawListener(this)
    node.discardDisplayList()
    content.clear()
    underlay?.clear()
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
