package so.oxy.bloom

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.drawable.AnimatedVectorDrawable
import android.widget.ImageView
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

/** The drawable compiled from RecordingMeter.bloom runs its group transforms on RenderThread. */
internal class RecordingMeter(context: Context) : ImageView(context) {
  private var recording = false
  private var visibleOnScreen = false

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    scaleType = ScaleType.FIT_CENTER
    setImageResource(R.drawable.bloom_recording_meter)
  }

  fun setRecording(value: Boolean) {
    if (recording == value) return
    recording = value
    updateArtwork()
  }

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    visibleOnScreen = isVisible
    updateArtwork()
  }

  override fun onDetachedFromWindow() {
    visibleOnScreen = false
    updateArtwork()
    super.onDetachedFromWindow()
  }

  private fun updateArtwork() {
    val current = drawable as? AnimatedVectorDrawable
    if (recording && visibleOnScreen) {
      if (current == null) {
        setImageResource(R.drawable.bloom_recording_meter_animated)
        (drawable as AnimatedVectorDrawable).start()
      }
    } else if (current != null) {
      current.stop()
      setImageResource(R.drawable.bloom_recording_meter)
    }
  }
}

internal class RecordingMeterManager : SimpleViewManager<RecordingMeter>() {
  override fun getName() = "BloomRecordingMeterV1"
  override fun createViewInstance(context: ThemedReactContext) = RecordingMeter(context)

  @ReactProp(name = "running")
  fun setRunning(view: RecordingMeter, running: Boolean) = view.setRecording(running)

  @ReactProp(name = "ink", customType = "Color")
  fun setInk(view: RecordingMeter, color: Int?) {
    view.imageTintList = color?.let { ColorStateList.valueOf(it) }
  }
}
