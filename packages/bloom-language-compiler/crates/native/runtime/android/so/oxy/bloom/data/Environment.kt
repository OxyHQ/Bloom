// Bloom's data layer on Kotlin (`@oxy.so/bloom-data`'s environment.ts): what the layer needs to
// know about the device (online, in front), its clock and timers, and where its work runs.
//
// The layer's state is guarded by one lock (`DataLock`): Bloom code reaches it from the main
// thread (a view's reads) and from tasks (`Task.run`, a mutation's `start`). Its fetches run as
// coroutines on `DataRuntime.scope` (the main dispatcher in an app), started undispatched so a
// read begins where it is asked for, as an async function's body does on the web.
package so.oxy.bloom.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/** The one lock of the data layer's state (reentrant: a listener may read the cache again). */
object DataLock

/** Time as the data layer reads it: the wall clock and one-shot timers (`Date.now`, `setTimeout`). */
interface DataClock {
  /** Milliseconds since 1970. */
  fun now(): Double

  /** Runs `run` after `ms`; the returned function cancels it. */
  fun schedule(ms: Double, run: () -> Unit): () -> Unit
}

/** Where the data layer's work runs and what time it reads; a test swaps both (`install`). */
object DataRuntime {
  @Volatile var scope: CoroutineScope = defaultScope()
    private set

  @Volatile var clock: DataClock = SystemClock
    private set

  /** A test's (or a host's) scope and clock. */
  fun install(scope: CoroutineScope, clock: DataClock) {
    this.scope = scope
    this.clock = clock
  }

  private fun defaultScope(): CoroutineScope =
    try {
      Dispatchers.Main.isDispatchNeeded(kotlin.coroutines.EmptyCoroutineContext)
      CoroutineScope(SupervisorJob() + Dispatchers.Main)
    } catch (_: Throwable) {
      // No main dispatcher (a plain JVM): one thread, so the layer's work stays in order.
      @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
      CoroutineScope(SupervisorJob() + Dispatchers.Default.limitedParallelism(1))
    }
}

/** The device's clock, with timers on the data layer's scope. */
object SystemClock : DataClock {
  override fun now(): Double = System.currentTimeMillis().toDouble()

  override fun schedule(ms: Double, run: () -> Unit): () -> Unit {
    val job =
      DataRuntime.scope.launch {
        delay(ms.toLong().coerceAtLeast(0))
        run()
      }
    return { job.cancel() }
  }
}

internal fun dataNow(): Double = DataRuntime.clock.now()

/** Resolves after `ms` (`environment.ts`'s `sleep`); a cancelled coroutine stops waiting. */
internal suspend fun dataSleep(ms: Double) {
  suspendCancellableCoroutine { continuation ->
    val cancel = DataRuntime.clock.schedule(ms) { if (continuation.isActive) continuation.resume(Unit) }
    continuation.invokeOnCancellation { cancel() }
  }
}

/** Runs `callback` after the next frame (16 ms with no frame clock); returns a cancel. */
fun afterFrame(callback: () -> Unit): () -> Unit = DataRuntime.clock.schedule(16.0, callback)

/** An environment change: every one is told (a banner needs going offline as much as a read needs coming back). */
enum class EnvironmentEvent { online, offline, focus, blur }

/**
 * Whether the device is online and the app in front. The host reports both (the network
 * callback and the process lifecycle); until it does, the device counts as online and in front.
 */
object DataEnvironment {
  @Volatile var online: Boolean = true
    private set

  @Volatile var focused: Boolean = true
    private set

  private val listeners = LinkedHashSet<(EnvironmentEvent) -> Unit>()

  /** Reports connectivity. Going online refetches stale reads. */
  fun setOnline(next: Boolean) {
    if (online == next) return
    online = next
    emit(if (next) EnvironmentEvent.online else EnvironmentEvent.offline)
  }

  /** Reports whether the app is in front. Coming to the front refetches stale reads. */
  fun setFocused(next: Boolean) {
    if (focused == next) return
    focused = next
    emit(if (next) EnvironmentEvent.focus else EnvironmentEvent.blur)
  }

  fun subscribe(listener: (EnvironmentEvent) -> Unit): () -> Unit {
    synchronized(DataLock) { listeners.add(listener) }
    return { synchronized(DataLock) { listeners.remove(listener) } }
  }

  /** Test seam: back to online and in front, without telling anyone. */
  fun resetForTests() {
    online = true
    focused = true
  }

  private fun emit(event: EnvironmentEvent) {
    val each = synchronized(DataLock) { listeners.toList() }
    for (listener in each) listener(event)
  }
}
