package so.oxy.bloom.lens

import android.content.Context
import android.os.Build
import android.view.View
import androidx.annotation.RequiresApi
import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.ReactPointerEventsView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import so.oxy.bloom.glassmenu.presentation.GlassMatchedSheetView

/** Fabric transports the two host tags. Geometry, capture and motion belong to the shared engine. */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
class GlassSheetMorphView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), ReactPointerEventsView {
  // Fabric hit-tests native Expo views independently of Android's onTouchEvent. The coating is
  // optical only; the actual sheet, its composer and its gestures remain the responder.
  override val pointerEvents: PointerEvents get() = PointerEvents.NONE

  var sourceTag = 0
  var targetTag = 0
  val transition = GlassMatchedSheetView(context)
  private val onSheetCaptured by EventDispatcher<Map<String, Any>>()
  private val onSheetProgress by EventDispatcher<Map<String, Any>>()
  private val onSheetSettled by EventDispatcher<Map<String, Any>>()
  private val onSheetUnavailable by EventDispatcher<Map<String, Any>>()
  private var scheduled = false
  private var firstAttempt = 0L

  init {
    addView(transition, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    transition.onCaptured = { onSheetCaptured(emptyMap()) }
    transition.onProgress = { onSheetProgress(mapOf("progress" to it)) }
    transition.onSettled = { onSheetSettled(mapOf("expanded" to it)) }
    transition.onUnavailable = { onSheetUnavailable(emptyMap()) }
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    transition.layout(0, 0, right - left, bottom - top)
    prepare()
  }


  private val retry = Runnable { scheduled = false; prepare() }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    prepare()
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(retry)
    scheduled = false
    firstAttempt = 0L
    super.onDetachedFromWindow()
  }

  fun prepare() {
    if (scheduled || !isAttachedToWindow || sourceTag == 0 || targetTag == 0) return
    val source = rootView.findViewById<View>(sourceTag) ?: appContext.currentActivity?.window?.decorView?.findViewById(sourceTag)
    val target = rootView.findViewById<View>(targetTag)
    if (source != null && target != null) {
      firstAttempt = 0L
      transition.setEndpoints(source, target)
      transition.prepare()
      return
    }
    val now = android.os.SystemClock.uptimeMillis()
    if (firstAttempt == 0L) firstAttempt = now
    if (now - firstAttempt >= 250L) {
      onSheetUnavailable(emptyMap())
      return
    }
    scheduled = true
    postOnAnimation(retry)
  }
}
