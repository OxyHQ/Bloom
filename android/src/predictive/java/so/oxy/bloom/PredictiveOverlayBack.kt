package so.oxy.bloom

import android.content.Context
import android.view.View
import android.view.WindowInsets
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.activity.findViewTreeOnBackPressedDispatcherOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.findViewTreeLifecycleOwner
import com.facebook.react.bridge.Arguments
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event

/**
 * A non-interactive child of the surface. The View tree resolves the right dispatcher
 * for both the portal in the Activity and an RN Modal in its own ComponentDialog.
 * The ordinary AndroidX callback priority leaves the keyboard ahead of the sheet.
 */
internal class PredictiveOverlayBack(
  context: Context,
  private val emit: (View, String, Float, Int) -> Unit,
) : View(context) {
  private var lifecycle: Lifecycle? = null
  private val observer = LifecycleEventObserver { _, _ -> updateOwner() }
  private var keyboard = false
  private var tracking = false
  private var interrupted = false
  private var edge = BackEventCompat.EDGE_LEFT
  var ownsBack = false
    set(value) {
      field = value
      updateOwner()
    }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    setWillNotDraw(true)
  }

  private val callback = object : OnBackPressedCallback(false) {
    override fun handleOnBackStarted(backEvent: BackEventCompat) {
      if (!isEnabled) return
      interrupted = false
      tracking = true
      edge = backEvent.swipeEdge
      send("start", backEvent.progress)
    }

    override fun handleOnBackProgressed(backEvent: BackEventCompat) {
      if (tracking) send("progress", backEvent.progress)
    }

    override fun handleOnBackCancelled() {
      cancelPreview()
      interrupted = false
    }

    override fun handleOnBackPressed() {
      // The dispatcher may still be completing a gesture begun under an old owner.
      // A hardware button, in contrast, arrives with no start or progress events.
      if (interrupted) {
        interrupted = false
        return
      }
      if (!isEnabled) return
      tracking = false
      send("commit", 1f)
    }
  }

  private fun send(phase: String, progress: Float) {
    emit(this, phase, progress.coerceIn(0f, 1f), edge)
  }

  private fun cancelPreview() {
    if (!tracking) return
    tracking = false
    interrupted = true
    send("cancel", 0f)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val owner = findViewTreeOnBackPressedDispatcherOwner() ?: return
    lifecycle = (findViewTreeLifecycleOwner() ?: owner).lifecycle
    keyboard = rootWindowInsets?.isVisible(WindowInsets.Type.ime()) == true
    owner.onBackPressedDispatcher.addCallback(callback)
    lifecycle?.addObserver(observer)
    updateOwner()
  }

  override fun onDetachedFromWindow() {
    dispose()
    super.onDetachedFromWindow()
  }

  fun dispose() {
    lifecycle?.removeObserver(observer)
    lifecycle = null
    updateOwner()
    callback.remove()
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    updateOwner()
  }

  override fun onVisibilityChanged(changedView: View, visibility: Int) {
    super.onVisibilityChanged(changedView, visibility)
    if (lifecycle != null) updateOwner()
  }

  override fun onApplyWindowInsets(insets: WindowInsets): WindowInsets {
    keyboard = insets.isVisible(WindowInsets.Type.ime())
    updateOwner()
    return super.onApplyWindowInsets(insets)
  }

  private fun updateOwner() {
    val eligible = ownsBack && !keyboard && isShown && hasWindowFocus() &&
      lifecycle?.currentState == Lifecycle.State.RESUMED
    if (!eligible) cancelPreview()
    if (callback.isEnabled != eligible) callback.isEnabled = eligible
  }
}

internal class PredictiveOverlayBackManager : SimpleViewManager<PredictiveOverlayBack>() {
  override fun getName() = "BloomPredictiveOverlayBack"

  override fun createViewInstance(context: ThemedReactContext) =
    PredictiveOverlayBack(context) { view, phase, progress, edge ->
      UIManagerHelper.getEventDispatcher(context)?.dispatchEvent(
        OverlayBackEvent(UIManagerHelper.getSurfaceId(view), view.id, phase, progress, edge),
      )
    }

  @ReactProp(name = "ownsBack")
  fun setOwnsBack(view: PredictiveOverlayBack, value: Boolean) { view.ownsBack = value }

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
    mutableMapOf("topBloomOverlayBack" to mapOf("registrationName" to "onBloomOverlayBack"))

  override fun onDropViewInstance(view: PredictiveOverlayBack) {
    view.dispose()
    super.onDropViewInstance(view)
  }
}

private class OverlayBackEvent(
  surfaceId: Int, viewId: Int, private val phase: String, private val progress: Float, private val edge: Int,
) : Event<OverlayBackEvent>(surfaceId, viewId) {
  override fun getEventName() = "topBloomOverlayBack"
  override fun canCoalesce() = false
  override fun getEventData() = Arguments.createMap().apply {
    putString("phase", phase)
    putDouble("progress", progress.toDouble())
    putString("edge", if (edge == BackEventCompat.EDGE_RIGHT) "right" else "left")
  }
}
