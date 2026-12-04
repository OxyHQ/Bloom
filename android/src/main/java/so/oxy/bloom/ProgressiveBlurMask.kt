package so.oxy.bloom

import android.graphics.BlendMode
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.views.view.ReactViewGroup
import com.facebook.react.views.view.ReactViewManager

/** The child draws the sibling BlurTarget's RenderNode; only this header-sized layer is masked. */
internal class ProgressiveBlurMask(context: ThemedReactContext) : ReactViewGroup(context) {
  private val mask = Paint().apply { blendMode = BlendMode.DST_IN }
  private val colors = intArrayOf(Color.BLACK, 0xe6000000.toInt(), 0x80000000.toInt(), 0x33000000, Color.TRANSPARENT)
  private val stops = floatArrayOf(0f, 0.2f, 0.5f, 0.8f, 1f)
  var fromBottom = false
    set(value) {
      if (field == value) return
      field = value
      updateMask()
    }

  private fun updateMask() {
    val end = height.toFloat()
    mask.shader = if (height == 0) null else LinearGradient(
      0f, if (fromBottom) end else 0f, 0f, if (fromBottom) 0f else end,
      colors, stops, Shader.TileMode.CLAMP
    )
    invalidate()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (h != oldh) updateMask()
  }

  override fun dispatchDraw(canvas: Canvas) {
    if (width == 0 || height == 0) return
    val layer = canvas.saveLayer(0f, 0f, width.toFloat(), height.toFloat(), null)
    super.dispatchDraw(canvas)
    canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), mask)
    canvas.restoreToCount(layer)
  }
}

internal class ProgressiveBlurMaskManager : ReactViewManager() {
  override fun getName() = "BloomProgressiveBlurMaskV1"
  override fun createViewInstance(context: ThemedReactContext): ReactViewGroup = ProgressiveBlurMask(context)

  @ReactProp(name = "fromBottom")
  fun setFromBottom(view: ReactViewGroup, value: Boolean) {
    (view as ProgressiveBlurMask).fromBottom = value
  }
}
