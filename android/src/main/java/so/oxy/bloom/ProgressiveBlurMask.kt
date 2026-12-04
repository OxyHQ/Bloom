package so.oxy.bloom

import android.graphics.BlendMode
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.views.view.ReactViewGroup
import com.facebook.react.views.view.ReactViewManager

/** The child draws the sibling BlurTarget's RenderNode; only this top-toolbar-sized layer is masked. */
internal open class ProgressiveBlurMask(context: ThemedReactContext) : ReactViewGroup(context) {
  private val mask = Paint().apply { blendMode = BlendMode.DST_IN }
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
      ProgressiveEdgeRamp.colors, ProgressiveEdgeRamp.stops, Shader.TileMode.CLAMP
    )
    invalidate()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (h != oldh) updateMask()
  }

  protected open fun drawBand(canvas: Canvas) { super.dispatchDraw(canvas) }

  override fun dispatchDraw(canvas: Canvas) {
    if (width == 0 || height == 0) return
    val layer = canvas.saveLayer(0f, 0f, width.toFloat(), height.toFloat(), null)
    drawBand(canvas)
    canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), mask)
    canvas.restoreToCount(layer)
  }
}

internal open class ProgressiveBlurMaskManager : ReactViewManager() {
  override fun getName() = "BloomProgressiveBlurMaskV1"
  override fun createViewInstance(context: ThemedReactContext): ReactViewGroup = ProgressiveBlurMask(context)

  @ReactProp(name = "fromBottom")
  fun setFromBottom(view: ReactViewGroup, value: Boolean) {
    (view as ProgressiveBlurMask).fromBottom = value
  }
}

internal class ProgressiveSiblingBlurManager : com.facebook.react.uimanager.SimpleViewManager<ProgressiveSiblingBlur>() {
  override fun getName() = "BloomProgressiveSiblingBlurV2"
  override fun createViewInstance(context: ThemedReactContext) = ProgressiveSiblingBlur(context)
  @ReactProp(name = "fromBottom") fun setEdge(view: ProgressiveSiblingBlur, value: Boolean) { view.fromBottom = value }
  @ReactProp(name = "sourceId", defaultInt = android.view.View.NO_ID)
  fun setSource(view: ProgressiveSiblingBlur, id: Int) { view.sourceId = id }
  @ReactProp(name = "underlayId", defaultInt = android.view.View.NO_ID)
  fun setUnderlay(view: ProgressiveSiblingBlur, id: Int) { view.underlayId = id }
  @ReactProp(name = "radiusPx")
  fun setRadius(view: ProgressiveSiblingBlur, value: Float) { view.radius = value }
}
