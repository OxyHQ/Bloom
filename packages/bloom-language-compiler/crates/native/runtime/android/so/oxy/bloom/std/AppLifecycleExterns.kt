// `stdlib/Bloom/AppLifecycle.bloom`'s externs for the kotlin-compose backend: the app is in front while
// one of its activities is started, counted by the application's activity callbacks (no lifecycle
// library). The count starts from the process's importance when the first observer arrives, since the
// activity that draws the app was started before it; callbacks run on the main thread.
package so.oxy.bloom.std

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.os.Bundle
import java.util.concurrent.CopyOnWriteArrayList

private object AppForeground {
  private val observers = CopyOnWriteArrayList<(Boolean) -> Unit>()
  private var started = -1
  private var registered = false

  private fun importanceSaysFront(): Boolean {
    val info = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(info)
    return info.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
  }

  val front: Boolean
    @Synchronized get() = if (started < 0) importanceSaysFront() else started > 0

  @Synchronized
  fun observe(onChange: (Boolean) -> Unit): () -> Unit {
    if (!registered) {
      registered = true
      started = if (importanceSaysFront()) 1 else 0
      (BloomPlatform.context as? Application)?.registerActivityLifecycleCallbacks(callbacks)
    }
    observers.add(onChange)
    return { observers.remove(onChange) }
  }

  private fun move(by: Int) {
    val was: Boolean
    val now: Boolean
    synchronized(this) {
      was = started > 0
      started = (started + by).coerceAtLeast(0)
      now = started > 0
    }
    if (was != now) observers.forEach { it(now) }
  }

  private val callbacks =
    object : Application.ActivityLifecycleCallbacks {
      override fun onActivityStarted(activity: Activity) = move(1)

      override fun onActivityStopped(activity: Activity) = move(-1)

      override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}

      override fun onActivityResumed(activity: Activity) {}

      override fun onActivityPaused(activity: Activity) {}

      override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}

      override fun onActivityDestroyed(activity: Activity) {}
    }
}

internal fun appIsForeground(): Boolean = AppForeground.front

internal fun observeAppForeground(onChange: (Boolean) -> Unit): () -> Unit = AppForeground.observe(onChange)
