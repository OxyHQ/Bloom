package so.oxy.bloom

import com.facebook.react.uimanager.IllegalViewOperationException
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.views.view.ReactViewGroup
import com.facebook.react.views.view.ReactViewManager

internal class CrossWindowBlur(private val reactContext: ThemedReactContext) : ReactViewGroup(reactContext) {
  private val updates = CrossWindowBlurUpdates(this)
  var sourceTag = 0
    set(value) {
      field = value
      bindSource()
    }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    bindSource()
  }

  override fun onDetachedFromWindow() {
    updates.disconnect()
    super.onDetachedFromWindow()
  }

  private fun bindSource() {
    val manager = if (isAttachedToWindow && sourceTag > 0)
      UIManagerHelper.getUIManagerForReactTag(reactContext, sourceTag) else null
    val source = try { manager?.resolveView(sourceTag) } catch (_: IllegalViewOperationException) { null }
    updates.bind(source)
  }
}

internal class CrossWindowBlurManager : ReactViewManager() {
  override fun getName() = "BloomCrossWindowBlurV1"
  override fun createViewInstance(context: ThemedReactContext): ReactViewGroup = CrossWindowBlur(context)

  @ReactProp(name = "sourceTag", defaultInt = 0)
  fun sourceTag(view: ReactViewGroup, tag: Int) { (view as CrossWindowBlur).sourceTag = tag }

  override fun onDropViewInstance(view: ReactViewGroup) {
    (view as CrossWindowBlur).sourceTag = 0
    super.onDropViewInstance(view)
  }
}
