package so.oxy.bloom

import android.os.Build
import android.view.View
import android.view.WindowInsets
import android.window.BackEvent
import android.window.OnBackAnimationCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import com.facebook.react.bridge.Arguments
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event

/** Window-scoped Android 14 gesture input. The shell's existing reveal draws each frame. */
@RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
internal class DrawerBackView(private val react: ThemedReactContext) : View(react) {
  init {
    isClickable = true
    isFocusable = true
  }

  var ownsBack = false
    set(value) { field = value; updateOwner() }

  private var dispatcher: OnBackInvokedDispatcher? = null
  private var tracking = false
  private var committed = false
  private val callback = object : OnBackAnimationCallback {
    override fun onBackStarted(event: BackEvent) {
      if (committed) return
      tracking = true
      emit("start", event.progress)
    }
    override fun onBackProgressed(event: BackEvent) {
      if (tracking) emit("progress", event.progress)
    }
    override fun onBackCancelled() = cancelPreview()
    override fun onBackInvoked() {
      if (dispatcher != null) commit()
    }
  }

  override fun performClick(): Boolean {
    super.performClick()
    if (ownsBack) commit()
    return true
  }

  private fun commit() {
    if (committed) return
    tracking = false
    committed = true
    emit("commit", 1f)
  }

  fun acknowledge() { committed = false }

  private fun cancelPreview() {
    if (tracking) emit("cancel", 0f)
    tracking = false
  }

  private fun unregister() {
    dispatcher?.unregisterOnBackInvokedCallback(callback)
    dispatcher = null
  }

  private fun updateOwner() {
    val next = if (ownsBack && isAttachedToWindow && hasWindowFocus() &&
      rootWindowInsets?.isVisible(WindowInsets.Type.ime()) != true) {
      findOnBackInvokedDispatcher()
    } else null
    if (next === dispatcher) return
    cancelPreview()
    unregister()
    if (next != null) {
      next.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback)
      dispatcher = next
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    updateOwner()
    requestApplyInsets()
  }

  override fun onWindowFocusChanged(focused: Boolean) {
    super.onWindowFocusChanged(focused)
    updateOwner()
  }

  override fun onApplyWindowInsets(insets: WindowInsets): WindowInsets {
    updateOwner()
    return super.onApplyWindowInsets(insets)
  }

  override fun onDetachedFromWindow() {
    // The shell is leaving. Its new owner controls the exposure now.
    tracking = false
    unregister()
    super.onDetachedFromWindow()
  }

  private fun emit(phase: String, progress: Float) {
    val events = UIManagerHelper.getEventDispatcherForReactTag(react, id) ?: return
    val data = Arguments.createMap().apply {
      putString("phase", phase)
      putDouble("progress", progress.coerceIn(0f, 1f).toDouble())
    }
    val surfaceId = UIManagerHelper.getSurfaceId(this)
    events.dispatchEvent(object : Event<Nothing>(surfaceId, id) {
      override fun getEventName() = "topDrawerBack"
      override fun getEventData() = data
      override fun canCoalesce() = false
    })
  }
}

@RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
internal class DrawerBackManager : SimpleViewManager<DrawerBackView>() {
  override fun getName() = "BloomDrawerBack"
  override fun createViewInstance(context: ThemedReactContext) = DrawerBackView(context)
  @ReactProp(name = "ownsBack") fun setOwner(view: DrawerBackView, enabled: Boolean) { view.ownsBack = enabled }
  @ReactProp(name = "acknowledgement") fun acknowledge(view: DrawerBackView, value: Int) { view.acknowledge() }
  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
    mutableMapOf("topDrawerBack" to mapOf("registrationName" to "onDrawerBack"))
}
