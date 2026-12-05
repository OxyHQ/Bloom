package so.oxy.bloom

import android.app.Application
import android.content.ComponentCallbacks2
import com.facebook.react.bridge.BridgeReactContext
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@Suppress("DEPRECATION")
class MemoryPressureModuleTest {
  @Test fun applicationTrimIsForwardedOnceWhileListenedToAndStopsAfterRelease() {
    val app: Application = RuntimeEnvironment.getApplication()
    val events = mutableListOf<String>()
    val react = object : BridgeReactContext(app) {
      override fun hasActiveReactInstance() = true
      override fun emitDeviceEvent(eventName: String, args: Any?) { events.add(eventName) }
    }
    val module = MemoryPressureModule(react)
    module.addListener("bloomMemoryPressure")
    module.addListener("bloomMemoryPressure")
    app.onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_RUNNING_MODERATE)
    assertEquals(emptyList<String>(), events)
    app.onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW)
    assertEquals(listOf("bloomMemoryPressure"), events)
    module.removeListeners(1.0)
    app.onLowMemory()
    assertEquals(2, events.size)
    module.removeListeners(1.0)
    app.onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_BACKGROUND)
    assertEquals(2, events.size)
    module.addListener("bloomMemoryPressure")
    module.invalidate()
    app.onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL)
    assertEquals(2, events.size)
  }
}
