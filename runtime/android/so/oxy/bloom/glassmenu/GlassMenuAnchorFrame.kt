package so.oxy.bloom.glassmenu

import android.content.Context
import android.graphics.Canvas
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import so.oxy.bloom.glassmenu.backdrop.GlassBackdrop

/**
 * The view a native host holds a menu's trigger in: a frame whose child is the trigger, anchoring a glass menu (see
 * [GlassMenuAnchorCore], which the React Native adapter's own view forwards to in the same way). It takes the touch, so a tap
 * on a trigger that is not a button itself reaches the core on its way up and opens the menu.
 */
open class GlassMenuAnchorFrame(context: Context, events: GlassMenuEvents) : FrameLayout(context), GlassBackdrop.OffPage {
  val core = GlassMenuAnchorCore(this, events)

  init {
    setWillNotDraw(false)
    isClickable = true
    core.glass = false
    core.morph = true
    core.openOnTap = true
  }

  override val offPage get() = core.offPage

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    core.onAttachedToWindow()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    core.onSizeChanged()
  }

  override fun onDetachedFromWindow() {
    core.onDetachedFromWindow()
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    core.onDraw(canvas)
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean = core.dispatchTouchEvent(event) { super.dispatchTouchEvent(it) }

  override fun onDescendantInvalidated(child: View, target: View) {
    if (!core.takeDescendantInvalidation(target)) super.onDescendantInvalidated(child, target)
  }

  override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
    if (core.hidesChild(child)) return false
    return super.drawChild(canvas, child, drawingTime)
  }

  override fun dispatchDraw(canvas: Canvas) = core.dispatchDraw(canvas) { super.dispatchDraw(it) }
}
