// Bloom's data layer on Kotlin (`@oxy.so/bloom-data`'s environment.ts): what the layer needs to
// know about the device (online, in front), its clock and timers, and where its work runs.
//
// The layer's state is guarded by one lock (`DataLock`, taken through `locked`): Bloom code reaches
// it from the main thread (a view's reads) and from tasks (`Task.run`, a mutation's `start`). No app
// code runs under it: a listener (`later`) and a fetch are called once the thread's outermost
// `locked` block has released it. Fetches run as coroutines on `DataRuntime.scope` (the main
// dispatcher in an app), started undispatched, so a read begins with the call that asks for it,
// as an async function's body does on the web.
package so.oxy.bloom.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/** The one lock of the data layer's state (reentrant). */
object DataLock

@PublishedApi internal val lockDepth: ThreadLocal<IntArray> = ThreadLocal.withInitial { IntArray(1) }

private val laterCalls: ThreadLocal<ArrayDeque<() -> Unit>> = ThreadLocal.withInitial { ArrayDeque() }

/** Runs `block` holding the data layer's lock; what it hands to `later` runs once the lock is released. */
@OptIn(kotlin.contracts.ExperimentalContracts::class)
inline fun <T> locked(block: () -> T): T {
  kotlin.contracts.contract { callsInPlace(block, kotlin.contracts.InvocationKind.EXACTLY_ONCE) }
  val depth = lockDepth.get()
  depth[0]++
  try {
    return synchronized(DataLock, block)
  } finally {
    depth[0]--
    if (depth[0] == 0) runLater()
  }
}

/** Calls `call` once this thread holds no `locked` block (at once when it holds none). */
fun later(call: () -> Unit) {
  if (lockDepth.get()[0] == 0) call() else laterCalls.get().addLast(call)
}

@PublishedApi
internal fun runLater() {
  val calls = laterCalls.get()
  while (true) {
    val call = calls.removeFirstOrNull() ?: return
    try {
      call()
    } catch (error: Throwable) {
      reportError(error)
    }
  }
}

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

  /** The host's frame clock: calls its argument after the next frame, and returns a cancel. */
  @Volatile var frames: ((() -> Unit) -> () -> Unit)? = null
    private set

  /** A test's (or a host's) scope and clock. */
  fun install(scope: CoroutineScope, clock: DataClock) {
    this.scope = scope
    this.clock = clock
  }

  /** The host's frame clock (`Choreographer.postFrameCallback` on Android), or `null` for none. */
  fun installFrames(frames: ((() -> Unit) -> () -> Unit)?) {
    this.frames = frames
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

/**
 * Runs `callback` after the next frame; returns a cancel. A host with a frame clock (Android's
 * `Choreographer`) installs it (`DataRuntime.installFrames`), and the callback runs on the data
 * layer's scope once that frame is drawn (the web's `requestAnimationFrame` then `setTimeout 0`);
 * with none, after 16 ms of the data layer's clock (the web's own fallback).
 */
fun afterFrame(callback: () -> Unit): () -> Unit {
  val frames = DataRuntime.frames ?: return DataRuntime.clock.schedule(16.0, callback)
  var cancelled = false
  var timer: (() -> Unit)? = null
  val cancelFrame = frames { if (!cancelled) timer = DataRuntime.clock.schedule(0.0) { if (!cancelled) callback() } }
  return {
    cancelled = true
    cancelFrame()
    timer?.invoke()
  }
}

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
    val changed = locked { (online != next).also { online = next } }
    if (changed) emit(if (next) EnvironmentEvent.online else EnvironmentEvent.offline)
  }

  /** Reports whether the app is in front. Coming to the front refetches stale reads. */
  fun setFocused(next: Boolean) {
    val changed = locked { (focused != next).also { focused = next } }
    if (changed) emit(if (next) EnvironmentEvent.focus else EnvironmentEvent.blur)
  }

  fun subscribe(listener: (EnvironmentEvent) -> Unit): () -> Unit {
    locked { listeners.add(listener) }
    return { locked { listeners.remove(listener) } }
  }

  /** Test seam: back to online and in front, without telling anyone. */
  fun resetForTests() {
    online = true
    focused = true
  }

  private fun emit(event: EnvironmentEvent) {
    val each = locked { listeners.toList() }
    for (listener in each) listener(event)
  }
}

/** Reports an error no caller sees (a listener's, a write-behind failure): the platform's log. */
fun reportError(error: Throwable) {
  System.err.println("bloom-data: $error")
}
