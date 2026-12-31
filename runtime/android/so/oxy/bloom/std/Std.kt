// The compiler's built-ins for the kotlin-compose backend (ADR 0003): what the checker
// knows without a standard library file (`count`, `xs[i]`, `trimmed()`, `print`, `Binding`,
// actors), as Kotlin. What `stdlib/Bloom/*.bloom` writes in Bloom is compiled through the
// backend (`--std JSON,Core`) into this package, and its externs are `Externs.kt`. Names and
// labels are Bloom's, so the emitter passes arguments through unchanged.
package so.oxy.bloom.std

import android.util.Log
import kotlinx.coroutines.async

/** A raw-valued enum (`enum Tab: String`): its case's raw value, what it codes as on the wire. */
interface RawValued<out R> {
  val rawValue: R
}

/** `Identifiable`: a value with a stable `id` (a list's key). */
interface Identifiable {
  // A concrete id keeps its own type. Only the list's string binding needs
  // a textual key (integer ids must not change type in the emitted model).
  val id: Any
}

/** A thrown Bloom value (`throw x`). */
class BloomError(val value: Any?) : Exception(value.toString())

/** What was thrown: a non-`Error` value its `BloomError` holds, any other `Throwable` itself. */
fun bloomThrown(caught: Throwable): Any? = if (caught is BloomError) caught.value else caught

/**
 * A caught `Throwable` that no Bloom `catch` or `try?` sees, thrown on (docs/bloom-ir.mdx,
 * "Semantics"): a trap (a failed `!` is Kotlin's `NullPointerException`, an index out of range
 * `IndexOutOfBoundsException`, `Int` overflow `Math.addExact`'s `ArithmeticException`, a failed
 * cast, the JVM's own `Error`s). What `throw` raised and an extern's platform failure (I/O, a
 * decode) are caught, and so is a coroutine's cancellation, as Swift's `CancellationError` is: a
 * `catch` that cleans up (TaskGroup's `values()` cancels its tasks) runs, and the coroutine stays
 * cancelled, so its next suspension throws again.
 */
fun bloomUncatchable(caught: Throwable) {
  if (caught is Error ||
    caught is NullPointerException ||
    caught is IndexOutOfBoundsException ||
    caught is ArithmeticException ||
    caught is ClassCastException
  ) {
    throw caught
  }
}

/**
 * A call into an app's `extern native` object (`Name.member(…)`): a failure of the platform code
 * crosses into Bloom as an error a `catch` sees (docs/bloom-ir.mdx, "Semantics"), so an exception
 * that is a trap in Bloom code (a `NullPointerException` in the object) is wrapped in
 * [BloomNativeError]. Any other exception (an `IOException`, a `BloomError`) passes as it is, and
 * the JVM's `Error`s and a coroutine's cancellation pass on.
 */
inline fun <T> bloomNative(call: () -> T): T =
  try {
    call()
  } catch (caught: Throwable) {
    throw if (caught is NullPointerException ||
      caught is IndexOutOfBoundsException ||
      caught is ArithmeticException ||
      caught is ClassCastException
    ) {
      BloomNativeError(caught)
    } else {
      caught
    }
  }

/** A platform failure inside an `extern native` call, as a Bloom error (its message the cause's). */
class BloomNativeError(cause: Throwable) : Exception(cause.message ?: cause.toString(), cause)

/** The main thread, for an `extern native` module's events and for `@MainActor` work. */
object BloomMain {
  /**
   * Where an `extern native` module's events are delivered: the main thread on Android (Platform.kt's
   * `BloomPlatformInit` installs a main-`Looper` poster as the app starts), so a listener may write
   * state a view reads; in place elsewhere (the JVM conformance programs).
   */
  @Volatile var post: (Runnable) -> Unit = { it.run() }

  @Volatile private var chosen: kotlinx.coroutines.CoroutineDispatcher? = null

  /**
   * Where main-actor work runs (MainActor.kt): Android's main thread (`Dispatchers.Main.immediate`,
   * which runs in place when already there). A JVM program has no main looper, so its harness sets
   * a single-thread dispatcher before it starts.
   */
  var dispatcher: kotlinx.coroutines.CoroutineDispatcher
    // Read on use: `Dispatchers.Main` throws where no main dispatcher is installed.
    get() = chosen ?: kotlinx.coroutines.Dispatchers.Main.immediate
    set(value) {
      chosen = value
    }
}

/** An `extern native` event listener as the object calls it: delivered through [BloomMain]. */
fun <T> bloomOnMain(listener: (T) -> Unit): (T) -> Unit = { value -> BloomMain.post(Runnable { listener(value) }) }

/** `try? f()`: its value, or `none` when it throws (a trap goes on, [bloomUncatchable]). */
inline fun <T> bloomTry(block: () -> T): T? =
  try {
    block()
  } catch (caught: Throwable) {
    bloomUncatchable(caught)
    null
  }

/**
 * Where every `Logger` line and `print` goes instead of Logcat when set (a crash reporter's
 * binding, a test): level, subsystem, category, message, as the TypeScript runtime's
 * `setLogSink` gives them.
 */
var bloomLogSink: ((String, String, String, String) -> Unit)? = null

/** A development build (debuggable): `Logger.debug` lines are kept. The activity sets it. */
var bloomDevelopment: Boolean = false

/** `print(_:)`: a log line (logcat tag `Bloom`), as the TypeScript runtime's `console.log`. */
fun print(message: String) {
  val sink = bloomLogSink
  if (sink != null) {
    sink("info", "print", "", message)
    return
  }
  Log.i("Bloom", message)
}

// `Int` is 64-bit (ADR 0003): counts and indices are `Long`; the JVM's collections take `Int`.

/** `xs.count`, `d.count`: a `Long`. */
val <T> Collection<T>.count: Long get() = size.toLong()
val <K, V> Map<K, V>.count: Long get() = size.toLong()

/** `s.count`: the user-perceived characters (extended grapheme clusters), as Swift counts them. */
val String.count: Long get() = characters().size.toLong()

/** `s.characters`: the extended grapheme clusters, each a `String`. */
fun String.characters(): List<String> {
  val it = java.text.BreakIterator.getCharacterInstance()
  it.setText(this)
  val out = ArrayList<String>()
  var start = it.first()
  var end = it.next()
  while (end != java.text.BreakIterator.DONE) {
    out.add(substring(start, end))
    start = end
    end = it.next()
  }
  return out
}

/** `xs[i]` with a 64-bit index. */
operator fun <T> List<T>.get(index: Long): T = get(index.toInt())

/** `xs.at(i)`: the element, or none past either end. */
fun <T> List<T>.at(index: Long): T? = if (index in 0 until size) get(index.toInt()) else null

/** `xs.enumerated()`: `(offset, element)` pairs. */
fun <T> Iterable<T>.enumerated(): List<Pair<Long, T>> = mapIndexed { i, x -> i.toLong() to x }

// The compiler's built-in members of String and Array (spec 4), as Kotlin.

/** `s.trimmed()`: without leading and trailing whitespace. */
fun String.trimmed(): String = trim()

fun String.lowercased(): String = lowercase()

fun String.uppercased(): String = uppercase()

/** `s.split(separator: ",")`. */
fun String.split(separator: String): List<String> = split(separator, ignoreCase = false, limit = 0)

/** `xs.joined(separator: ", ")`. */
fun List<String>.joined(separator: String = ""): String = joinToString(separator)

/**
 * `sleep(for:)`: suspends, cancellably (the coroutine's cancellation is the task's). Hand-written
 * until `Concurrency.bloom` compiles through the backend (its `Foreign` handles need typed
 * runtime classes first).
 */
suspend fun sleep(`for`: Duration) {
  kotlinx.coroutines.delay(`for`.milliseconds.toLong())
}

/** `Binding(get:set:)`, `$state`: a value and its setter. */
class Binding<T>(val get: () -> T, val set: (T) -> Unit) {
  val value: T get() = get()
}

/**
 * `Binding(get: v, set: f)` whose getter may be `none` (an optional selection: nothing chosen yet, `String?`) and whose setter takes
 * a chosen value (`(String) -> Unit`), as Bloom's checker types it: a `Binding<T?>` (what a `Picker` over a `String?` reads) that
 * hands [set] a value and never `null`.
 */
fun <T : Any> optionalBinding(get: () -> T?, set: (T) -> Unit): Binding<T?> = Binding(get) { value -> if (value != null) set(value) }

/**
 * An actor's serial executor: its jobs one at a time, re-entrant at a suspension (Swift's), on
 * `Dispatchers.Default`. A call to an idle actor starts it through the caller's dispatcher, after
 * the caller's turn ends, as the TypeScript runtime's `actorQueue` starts after the current job
 * (`Promise.resolve().then`): the calls one turn makes (three `async let`s) are all queued, in
 * order, before the first runs, so a job that yields goes behind them, as on TS. Started on
 * Default at once (`limitedParallelism(1)`), the first call ran and yielded before the others
 * were queued, and the order changed with the runner's load (tests/jvm/actor-reentrancy). A
 * resumption (after the call awaited other work) starts it on Default at once: only a call's
 * start waits for its caller's turn, so a busy caller (the UI thread) never holds an actor back.
 */
class BloomActorExecutor {
  private val jobs = ArrayDeque<Runnable>()
  private var started = false

  /** Queues `job`; an idle actor starts after `caller`'s turn (`null`: at once, on Default). */
  internal fun enqueue(job: Runnable, caller: kotlin.coroutines.ContinuationInterceptor?) {
    synchronized(this) {
      jobs.addLast(job)
      if (started) return
      started = true
    }
    val start = Runnable { kotlinx.coroutines.Dispatchers.Default.dispatch(kotlin.coroutines.EmptyCoroutineContext, Runnable { drain() }) }
    val none = kotlin.coroutines.EmptyCoroutineContext
    try {
      when {
        // From another actor's job: after that job, on its executor.
        caller is BloomActorHop -> caller.executor.enqueue(start, null)
        // `Dispatchers.Main.immediate` would run it now: the main thread's next turn instead.
        caller is kotlinx.coroutines.MainCoroutineDispatcher -> kotlinx.coroutines.Dispatchers.Main.dispatch(none, start)
        caller is kotlinx.coroutines.CoroutineDispatcher && caller.isDispatchNeeded(none) -> caller.dispatch(none, start)
        else -> start.run()
      }
    } catch (_: java.util.concurrent.RejectedExecutionException) {
      start.run()
    }
  }

  /**
   * Runs the queued jobs in order; after a batch it lets the pool run others, still started. A
   * job that throws (a coroutine's own reports its failure, so only a foreign `Runnable` could)
   * leaves the rest to a drain started again first, so the actor never stalls started.
   */
  private fun drain() {
    repeat(64) {
      val job = synchronized(this) {
        jobs.removeFirstOrNull() ?: run {
          started = false
          return
        }
      }
      try {
        job.run()
      } catch (failure: Throwable) {
        redrain()
        throw failure
      }
    }
    redrain()
  }

  private fun redrain() {
    kotlinx.coroutines.Dispatchers.Default.dispatch(kotlin.coroutines.EmptyCoroutineContext, Runnable { drain() })
  }

  /** Runs `block` isolated to this actor: in place when the caller already is, else queued. */
  suspend fun <T> isolate(block: suspend () -> T): T {
    val caller = kotlin.coroutines.coroutineContext[kotlin.coroutines.ContinuationInterceptor]
    if (caller is BloomActorHop && caller.executor === this) return block()
    return kotlinx.coroutines.withContext(BloomActorHop(this, caller)) { block() }
  }
}

/**
 * One call's way onto its actor: its jobs queue on the executor. The first is the call's start,
 * made on the caller's thread during its turn; the rest are resumptions, from any thread.
 */
internal class BloomActorHop(val executor: BloomActorExecutor, private val caller: kotlin.coroutines.ContinuationInterceptor?) :
  kotlinx.coroutines.CoroutineDispatcher() {
  @Volatile private var startedCall = false

  override fun dispatch(context: kotlin.coroutines.CoroutineContext, block: Runnable) {
    val first = !startedCall
    startedCall = true
    executor.enqueue(block, if (first) caller else null)
  }
}

/**
 * `actor` (2.0): an actor's methods run on its own serial executor, one at a time, as Swift
 * isolates an actor's state. A method calling another of the same actor's runs in place (no
 * deadlock, unlike a `Mutex`); suspension points interleave as Swift's do.
 */
abstract class BloomActor {
  private val executor = BloomActorExecutor()

  protected suspend fun <T> isolated(block: suspend () -> T): T = executor.isolate(block)
}

/** `EnvironmentKey("session", default: v)`: an app's environment value, provided by `.environment(\.k, v)`. */
class EnvironmentKey<T>(val name: String, default: T) {
  val local: androidx.compose.runtime.ProvidableCompositionLocal<T> = androidx.compose.runtime.compositionLocalOf { default }

  val current: T
    @androidx.compose.runtime.Composable get() = local.current
}

/** Swift's `lazy var`: its value computed on the first read (unless set before), then kept. */
class BloomLazy<T>(private val initial: () -> T) {
  private var set = false
  private var value: Any? = null

  operator fun getValue(owner: Any?, property: kotlin.reflect.KProperty<*>): T {
    if (!set) {
      value = initial()
      set = true
    }
    @Suppress("UNCHECKED_CAST")
    return value as T
  }

  operator fun setValue(owner: Any?, property: kotlin.reflect.KProperty<*>, newValue: T) {
    value = newValue
    set = true
  }
}

/**
 * An `@Observable` class's `var` with no value of its own, which its `init` writes (`var collapsed: Bool`,
 * `self.collapsed = collapsed`): snapshot state from that first write on. The checker holds every `init` to
 * write it before any read, as Swift does.
 */
class BloomInitState<T> {
  private var state: androidx.compose.runtime.MutableState<T>? = null

  operator fun getValue(owner: Any?, property: kotlin.reflect.KProperty<*>): T =
    checkNotNull(state) { "${property.name} is read before its init writes it" }.value

  operator fun setValue(owner: Any?, property: kotlin.reflect.KProperty<*>, newValue: T) {
    val kept = state
    if (kept == null) state = androidx.compose.runtime.mutableStateOf(newValue) else kept.value = newValue
  }
}

/** TS's `Partial<T>` (`T.patch(field: v)`): some of `T`'s fields, by name. */
data class Partial<T>(val fields: Map<String, Any?> = emptyMap())

/** `async let a = f()`: `f()` started now as a child of the block's scope; `await a` is its result. */
fun <T> kotlinx.coroutines.CoroutineScope.bloomAsync(block: suspend kotlinx.coroutines.CoroutineScope.() -> T): kotlinx.coroutines.Deferred<T> =
  async(block = block)
