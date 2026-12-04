package so.oxy.bloom.glassmenu.backdrop

import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderNode
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi
import java.lang.ref.WeakReference
import java.util.WeakHashMap

// The window backdrop: the page behind every glass surface of the window (menus, tab bar, search, create circle).
// One per window root. It is recorded in the root's preDraw, never inside a surface's own draw, so a surface that is
// a descendant of the recorded page cannot record itself (that recursion overflowed RenderThread).
//
// Consumers call register(view, baseColor) and unregister(view). A registered view that is a direct child of the root
// (the menu overlay) is left out of the recording. Surfaces that live inside the page skip their own drawing while
// `recording` is true (dispatchDraw / onDraw check it), so they are not recorded into the backdrop.
//
// The recording holds the page by reference: drawing a child of the root draws each of its children as that view's own
// RenderNode, so whatever redraws in the page (a scroll, a video, an animation) reaches every glass surface through
// those nodes, and no surface records again for it. The recording itself changes only with the window's layout (its
// size and children), the registered surfaces and the base colour. Recorded again for any redraw in the page, it would
// make every surface record again too, at the page's frame rate, for an animation nowhere near the glass.
//
// A surface samples the page through a lens of its own (GlassLens), which holds the page only while the region behind
// the surface changes. Before each frame the backdrop finds what changed, in window rects, and tells every lens.
class GlassBackdrop private constructor(private val root: ViewGroup) :
  ViewTreeObserver.OnPreDrawListener, ViewTreeObserver.OnGlobalLayoutListener {
  val node = RenderNode("GlassBackdrop")

  private val excluded = LinkedHashMap<View, () -> Int>()
  private var colorSource: (() -> Int)? = null
  private var stale = true
  private var recordedColor = 0
  private val lenses = ArrayList<GlassLens>()
  private val dirt = ArrayList<Rect>()
  private val dirtRect = RectF()
  // The place, transform, scroll, alpha and visibility of each view seen on a dirty path, as of the last frame.
  private class Seen(val shape: FloatArray, val bounds: RectF, var clipped: Boolean)
  private val seen = WeakHashMap<View, Seen>()
  private val nextBounds = RectF()
  private val shape = FloatArray(ShapeSize)
  // Track the last whole-window invalidation and each damaged rectangle during the still interval, oldest first.
  private var wholeChangedAt = 0L
  private val recentAt = ArrayDeque<Long>()
  private val recentDirt = ArrayDeque<Rect>()

  // Bumped each time the page is recorded: consumers that cache the backdrop regenerate when it changes.
  var version: Int = 0
    private set

  fun register(view: View, color: () -> Int) {
    val first = excluded.isEmpty()
    val added = excluded.put(view, color) == null
    colorSource = color
    if (added) stale = true
    if (first) {
      root.viewTreeObserver.addOnPreDrawListener(this)
      root.viewTreeObserver.addOnGlobalLayoutListener(this)
    }
  }

  fun unregister(view: View) {
    val removed = excluded.remove(view) ?: return
    if (colorSource === removed) colorSource = excluded.values.lastOrNull()
    stale = true
    if (excluded.isEmpty()) {
      if (root.viewTreeObserver.isAlive) {
        root.viewTreeObserver.removeOnPreDrawListener(this)
        root.viewTreeObserver.removeOnGlobalLayoutListener(this)
      }
      node.discardDisplayList()
      seen.clear()
      dirt.clear()
      recentAt.clear()
      recentDirt.clear()
    }
  }

  override fun onGlobalLayout() {
    stale = true
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  fun lens(): GlassLens = GlassLens(this).also { lenses.add(it) }

  fun drop(lens: GlassLens) {
    lenses.remove(lens)
  }

  override fun onPreDraw(): Boolean {
    val color = colorSource?.invoke() ?: android.graphics.Color.BLACK
    // hwui drops the display list of a node that has left every tree: the window's (a stopped window), and every lens
    // and still that held the page. Drawn as it is then, the page is empty and every glass on it draws black.
    val whole = stale || color != recordedColor || !node.hasDisplayList()
    if (whole) record(color)
    val now = SystemClock.uptimeMillis()
    if (lenses.isNotEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      dirt.clear()
      if (!whole && root.isDirty) collectDirt(root)
      remember(whole, now)
      for (lens in lenses) lens.frame(if (whole) null else dirt, now)
    } else {
      wholeChangedAt = now
    }
    return true
  }

  private fun remember(whole: Boolean, now: Long) {
    while (recentAt.isNotEmpty() && now - recentAt.first() > GlassLens.StillAfterMs) {
      recentAt.removeFirst()
      recentDirt.removeFirst()
    }
    if (whole) {
      wholeChangedAt = now
      recentAt.clear()
      recentDirt.clear()
    } else {
      // A caret at the bottom and an avatar at the top can change in the same frame.
      // Keeping the individual rectangles avoids waking every lens between them.
      for (rect in dirt) {
        recentAt.addLast(now)
        recentDirt.addLast(rect)
      }
    }
  }

  // The last time anything in [region] (window px) changed, as far back as a lens waits before a still: a lens that
  // starts sampling a region now can show a still of it as soon as the page there has been quiet that long.
  fun lastChangeIn(region: Rect, now: Long): Long {
    for (index in recentDirt.lastIndex downTo 0) {
      val at = recentAt[index]
      if (now - at > GlassLens.StillAfterMs) break
      if (Rect.intersects(recentDirt[index], region)) return at
    }
    return wholeChangedAt
  }

  // What redraws in this frame, from the dirty flags Android keeps under hardware rendering (it keeps no dirty rects):
  // each dirty view none of whose children is dirty, and each child of a dirty view whose place, transform, scroll,
  // alpha or visibility changed (a change of those can mark only its parent).
  // Left out: the glass surfaces, views drawn off the page (OffPage), views that show nothing (hidden or clear), and
  // views off the window. A pager's off-screen page is one: Compose draws an interop page only while it is on screen,
  // so the page's holder keeps the dirty flag it took when it moved away, frame after frame, with nothing under it
  // redrawing.
  private fun collectDirt(group: ViewGroup) {
    var dirtyChild = false
    for (index in 0 until group.childCount) {
      val child = group.getChildAt(index)
      if (child in excluded || (child as? OffPage)?.offPage == true) {
        dirtyChild = dirtyChild || child.isDirty
        continue
      }
      noteMovement(group, child)
      if (!child.isDirty) continue
      dirtyChild = true
      if (child.visibility != View.VISIBLE || child.alpha == 0f) continue
      if (child is ViewGroup) collectDirt(child) else addDirt(child)
    }
    if (!dirtyChild) addDirt(group)
  }

  // A view in the page whose drawing is not part of it while [offPage] (a trigger whose lens and content the menu
  // overlay draws): what redraws in it does not change what the glass samples.
  interface OffPage {
    val offPage: Boolean
  }

  private fun noteMovement(group: ViewGroup, view: View) {
    shape[0] = view.left.toFloat()
    shape[1] = view.top.toFloat()
    shape[2] = view.right.toFloat()
    shape[3] = view.bottom.toFloat()
    shape[4] = view.scrollX.toFloat()
    shape[5] = view.scrollY.toFloat()
    shape[6] = view.translationX
    shape[7] = view.translationY
    shape[8] = view.scaleX
    shape[9] = view.scaleY
    shape[10] = view.rotation
    shape[11] = view.alpha
    shape[12] = view.visibility.toFloat()
    shape[13] = view.rotationX
    shape[14] = view.rotationY
    shape[15] = view.pivotX
    shape[16] = view.pivotY
    shape[17] = view.z
    val last = seen[view]
    if (last != null && last.shape.contentEquals(shape)) return
    nextBounds.set(0f, 0f, view.width.toFloat(), view.height.toFloat())
    if (!view.matrix.isIdentity) view.matrix.mapRect(nextBounds)
    nextBounds.offset((view.left - group.scrollX).toFloat(), (view.top - group.scrollY).toFloat())
    // A clipped, unraised child paints inside its transformed bounds. Its old and new
    // positions suffice even across a large jump. Keep the parent for unbounded paint.
    val clipped = group.clipChildren && view.z == 0f && view.animation == null
    if (last == null || !clipped || !last.clipped) {
      addDirt(group)
      addDirt(view)
    } else {
      addDirt(group, last.bounds)
      if (last.bounds != nextBounds) addDirt(group, nextBounds)
    }
    if (last == null) seen[view] = Seen(shape.copyOf(), RectF(nextBounds), clipped)
    else {
      shape.copyInto(last.shape)
      last.bounds.set(nextBounds)
      last.clipped = clipped
    }
  }

  // The view's bounds in the root's coordinates (the backdrop's), through every transform and scroll above it.
  private fun addDirt(view: View, local: RectF? = null) {
    if (local == null) dirtRect.set(0f, 0f, view.width.toFloat(), view.height.toFloat())
    else dirtRect.set(local)
    var current = view
    while (current !== root) {
      if (!current.matrix.isIdentity) current.matrix.mapRect(dirtRect)
      dirtRect.offset(current.left.toFloat(), current.top.toFloat())
      val parent = current.parent as? View ?: return
      dirtRect.offset(-parent.scrollX.toFloat(), -parent.scrollY.toFloat())
      current = parent
    }
    if (!dirtRect.intersects(0f, 0f, root.width.toFloat(), root.height.toFloat())) return
    val rect = Rect()
    dirtRect.roundOut(rect)
    dirt.add(rect)
  }

  private fun record(color: Int) {
    val width = root.width
    val height = root.height
    if (width <= 0 || height <= 0) return
    node.setPosition(0, 0, width, height)
    // Consumers below the root (the tab bar) are hidden while the page is recorded: ViewGroup does not draw invisible
    // children, so their display lists are not re-recorded inside this recording (that recursed until RenderThread
    // overflowed). Direct children of the root (the menu overlay) are excluded from the loop instead.
    val hidden = ArrayList<View>()
    for (view in excluded.keys) {
      if (view.rootView === root && view.parent !== root && view.visibility == View.VISIBLE) {
        view.visibility = View.INVISIBLE
        hidden.add(view)
      }
    }
    recording = true
    try {
      val canvas = node.beginRecording(width, height)
      canvas.drawColor(color)
      root.background?.draw(canvas)
      for (index in 0 until root.childCount) {
        val child = root.getChildAt(index)
        if (child in excluded || child.visibility != View.VISIBLE) continue
        if (child.id == android.R.id.statusBarBackground || child.id == android.R.id.navigationBarBackground) continue
        child.draw(canvas)
      }
      node.endRecording()
    } finally {
      recording = false
      for (view in hidden) view.visibility = View.VISIBLE
    }
    stale = false
    recordedColor = color
    version += 1
  }

  companion object {
    private val byRoot = WeakHashMap<ViewGroup, WeakReference<GlassBackdrop>>()
    private const val ShapeSize = 18

    // True while a backdrop is being recorded. Surfaces inside the page must not draw then.
    @Volatile
    var recording: Boolean = false
      private set

    // A window owns its backdrop through the active observer/consumers. The registry
    // must not own the window through a backdrop's strong reference back to its root.
    fun forRoot(root: ViewGroup): GlassBackdrop =
      byRoot[root]?.get() ?: GlassBackdrop(root).also { byRoot[root] = WeakReference(it) }
  }
}
