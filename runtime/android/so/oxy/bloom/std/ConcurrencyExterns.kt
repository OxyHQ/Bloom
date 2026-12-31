// The standard library's Concurrency externs (stdlib/Bloom/Concurrency.bloom's `extern module
// "./runtime"`) on Kotlin, as the TypeScript runtime's over promises and AbortSignal: its platform
// types (`TaskSignal`, `TaskHandle<T>`, `Pending<T>`, `Channel<T>`) are classes here, under the
// names Concurrency.bloom aliases, and its functions run on kotlinx.coroutines. `Task.run` is
// unstructured work (Swift's `Task { }`), on a scope of its own that no failure cancels.
package so.oxy.bloom.std

import android.view.Choreographer
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** One refresh, posted on the UI looper even for work started by Task.run. */
internal suspend fun displayFrameMs(): Double = withContext(Dispatchers.Main.immediate) {
  suspendCancellableCoroutine { continuation ->
    val clock = Choreographer.getInstance()
    val callback = Choreographer.FrameCallback { nanos -> continuation.resume(nanos / 1_000_000.0) }
    clock.postFrameCallback(callback)
    continuation.invokeOnCancellation { clock.removeFrameCallback(callback) }
  }
}

/** A task's cancellation: `aborted` once `cancel()` was called (the web's `AbortSignal`). */
class TaskSignal {
  private val listeners = java.util.concurrent.CopyOnWriteArrayList<() -> Unit>()

  @Volatile var aborted: Boolean = false
    internal set(value) {
      field = value
      if (value) listeners.forEach { it() }
    }

  /** Runs [listener] when the signal fires (now, when it already has): the web's `signal.addEventListener('abort')`. */
  fun onAbort(listener: () -> Unit) {
    listeners.add(listener)
    if (aborted) listener()
  }
}

/** A value to come, which `await` waits for (the web's `Promise`). */
class Pending<T> internal constructor(internal val deferred: Deferred<T>) {
  suspend fun await(): T = deferred.await()
}

/** Work started by `Task.run`: its signal, its result to come, and its cancellation. */
class TaskHandle<T> internal constructor(val signal: TaskSignal, internal val deferred: Deferred<T>) {
  val value: Pending<T> get() = Pending(deferred)

  fun cancel() {
    signal.aborted = true
    deferred.cancel()
  }
}

/** Values sent to every listener, until `finish()` (an `AsyncStream`'s). */
class Channel<T> {
  private val listeners = mutableListOf<Pair<(T) -> Unit, () -> Unit>>()
  private var finished = false

  @Synchronized fun send(value: T) {
    if (finished) return
    for ((each, _) in listeners.toList()) each(value)
  }

  @Synchronized fun finish() {
    if (finished) return
    finished = true
    for ((_, onFinish) in listeners.toList()) onFinish()
    listeners.clear()
  }

  /** Calls `each` with every value sent from now on; a finished channel calls `onFinish` at once. */
  @Synchronized fun listen(each: (T) -> Unit, onFinish: () -> Unit): () -> Unit {
    if (finished) {
      onFinish()
      return {}
    }
    val entry = each to onFinish
    listeners.add(entry)
    return { synchronized(this) { listeners.remove(entry) } }
  }
}

/** Where `Task.run`'s work runs: no failure of one cancels another. */
internal val bloomTasks = CoroutineScope(SupervisorJob() + Dispatchers.Default)

internal suspend fun sleepMs(ms: Double, signal: TaskSignal?) {
  if (signal?.aborted == true) throw CancellationException("cancelled")
  delay(ms.toLong())
}

internal fun <T> spawn(work: suspend (TaskSignal) -> T): TaskHandle<T> {
  val signal = TaskSignal()
  return TaskHandle(signal, bloomTasks.async { work(signal) })
}

/** Whether [handle] ends (with a value, a throw or a cancellation) within [ms]: `withTimeout`'s race. */
internal suspend fun <T> settlesWithin(ms: Double, handle: TaskHandle<T>): Boolean =
  kotlinx.coroutines.withTimeoutOrNull(ms.toLong().coerceAtLeast(0L)) {
    handle.deferred.join()
    true
  } ?: false

internal suspend fun <T> awaitAll(values: List<Pending<T>>): List<T> = values.map { it.deferred }.let { kotlinx.coroutines.awaitAll(*it.toTypedArray()) }

internal fun isCancellation(error: Throwable): Boolean = error is CancellationException || error is AccountLeftException

/**
 * What a scoped client's request throws once its account is no longer in front (AccountScope.bloom): a cancellation to Bloom
 * (`isCancelled`), but a plain exception to the coroutines, so it never cancels the task that made the request.
 */
class AccountLeftException(val account: String) : Exception("The account $account is no longer in front")

internal fun accountLeftError(account: String): Throwable = AccountLeftException(account)

internal fun accountLeftOf(error: Throwable): String? = (bloomThrown(error) as? AccountLeftException)?.account ?: (error as? AccountLeftException)?.account

internal fun <T> channel(): Channel<T> = Channel()

/** `.refreshable`: setting the state true runs `action`, and clears it when the action ends. */
internal fun refreshRun(state: Binding<Boolean>, action: suspend () -> Unit): Binding<Boolean> =
  Binding(state.get) { on ->
    state.set(on)
    if (on) {
      bloomTasks.launch(Dispatchers.Main.immediate) {
        try {
          action()
        } finally {
          state.set(false)
        }
      }
    }
  }

/** Each actor's serial executor (Std.kt's `BloomActorExecutor`, `BloomActor`'s). */
private val actorExecutors = java.util.Collections.synchronizedMap(java.util.WeakHashMap<Any, BloomActorExecutor>())

private fun executorOf(actor: Any?): BloomActorExecutor = actorExecutors.getOrPut(actor ?: Unit) { BloomActorExecutor() }

/** An actor's method (`actorIsolatedAsync`): run on the actor's serial executor. */
internal suspend fun <A, T> actorQueue(actor: A, work: suspend () -> T): T = executorOf(actor).isolate(work)

/** `actorIsolated` of a method that does not suspend. */
internal suspend fun <A, T> actorQueueSync(actor: A, work: () -> T): T = executorOf(actor).isolate { work() }

/** Each name's lock (`withExclusiveLock`): one process runs the app, so a mutex per name is the whole lock. Never dropped: names are few. */
private val exclusiveLocks = java.util.concurrent.ConcurrentHashMap<String, Mutex>()

/** `withExclusiveLock`: [work] while the app holds [name] alone; another holder of the name waits until it ends. */
internal suspend fun <T> exclusiveLock(name: String, work: suspend () -> T): T =
  exclusiveLocks.getOrPut(name) { Mutex() }.withLock { work() }
