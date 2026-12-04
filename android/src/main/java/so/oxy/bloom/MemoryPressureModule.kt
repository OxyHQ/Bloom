package so.oxy.bloom

import android.content.ComponentCallbacks2
import android.content.res.Configuration
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** Android AppState reports foreground transitions, but does not emit RN's iOS memoryWarning. */
internal class MemoryPressureModule(private val react: ReactApplicationContext) :
  ReactContextBaseJavaModule(react), ComponentCallbacks2 {
  override fun getName() = "BloomMemoryPressureV1"
  private var listeners = 0

  @Synchronized @ReactMethod fun addListener(eventName: String) {
    if (eventName != EVENT) return
    if (listeners++ == 0) react.applicationContext.registerComponentCallbacks(this)
  }

  @Synchronized @ReactMethod fun removeListeners(count: Double) {
    val remaining = (listeners - count.toInt()).coerceAtLeast(0)
    if (listeners > 0 && remaining == 0) react.applicationContext.unregisterComponentCallbacks(this)
    listeners = remaining
  }

  @Synchronized override fun invalidate() {
    removeListeners(listeners.toDouble())
    super.invalidate()
  }

  @Suppress("DEPRECATION")
  override fun onTrimMemory(level: Int) {
    if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) notifyPressure()
  }

  @Deprecated("Older Android versions deliver low-memory notifications here")
  override fun onLowMemory() = notifyPressure()
  override fun onConfigurationChanged(configuration: Configuration) = Unit

  private fun notifyPressure() {
    if (react.hasActiveReactInstance()) react.emitDeviceEvent(EVENT, null)
  }

  private companion object {
    const val EVENT = "bloomMemoryPressure"
  }
}
