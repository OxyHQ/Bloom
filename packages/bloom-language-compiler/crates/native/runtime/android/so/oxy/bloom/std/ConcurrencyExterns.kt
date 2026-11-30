// The standard library's Concurrency externs (stdlib/Bloom/Concurrency.bloom's `extern module
// "./runtime"`) on Kotlin, as the TypeScript runtime's over promises and AbortSignal: its platform
// types (`TaskSignal`, `TaskHandle<T>`, `Pending<T>`, `Channel<T>`) are classes here, under the
// names Concurrency.bloom aliases, and its functions run on kotlinx.coroutines. `Task.run` is
// unstructured work (Swift's `Task { }`), on a scope of its own that no failure cancels.
package so.oxy.bloom.std

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A task's cancellation: `aborted` once `cancel()` was called (the web's `AbortSignal`). */
class TaskSignal {
  @Volatile var aborted: Boolean = false
    internal set
}

/** A value to come, which `await` waits for (the web's `Promise`). */
class Pending<T> internal constructor(internal val deferred: Deferred<T>) {
  suspend fun await(): T = deferred.await()
}

/** Work started by `Task.run`: its signal, its result to come, and its cancellation. */
class TaskHandle<T> internal constructor(val signal: TaskSignal, private val deferred: Deferred<T>) {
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

internal suspend fun <T> awaitAll(values: List<Pending<T>>): List<T> = values.map { it.deferred }.let { kotlinx.coroutines.awaitAll(*it.toTypedArray()) }

internal fun isCancellation(error: Throwable): Boolean = error is CancellationException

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

/** Each actor's serial dispatcher: its work one at a time, reentrant at a suspension (Swift's). */
private val actorDispatchers = java.util.Collections.synchronizedMap(java.util.WeakHashMap<Any, kotlinx.coroutines.CoroutineDispatcher>())

private fun dispatcherOf(actor: Any?): kotlinx.coroutines.CoroutineDispatcher =
  actorDispatchers.getOrPut(actor ?: Unit) { Dispatchers.Default.limitedParallelism(1) }

/** An actor's method (`actorIsolatedAsync`): run on the actor's serial dispatcher. */
internal suspend fun <A, T> actorQueue(actor: A, work: suspend () -> T): T = withContext(dispatcherOf(actor)) { work() }

/** `actorIsolated` of a method that does not suspend. */
internal suspend fun <A, T> actorQueueSync(actor: A, work: () -> T): T = withContext(dispatcherOf(actor)) { work() }
