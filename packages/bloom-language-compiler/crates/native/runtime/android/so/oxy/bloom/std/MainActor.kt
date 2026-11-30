// `@MainActor` (Swift's global actor) on Kotlin: a `@MainActor` class's state, and a
// `@MainActor` function's work, are confined to one thread, the main one. Code isolated there
// calls them in place; an `await` from anywhere else runs them here (`mainIsolated`), and a
// `Task.run` started on the main actor runs its work here too (`spawnMain`), as Swift's
// `Task { }` inherits its actor.
package so.oxy.bloom.std

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.withContext

/**
 * Where main-actor work runs: Android's main thread (`Dispatchers.Main.immediate`, which runs in
 * place when already there). A JVM program has no main looper, so its harness sets a
 * single-thread dispatcher before it starts.
 */
object BloomMain {
  @Volatile private var chosen: CoroutineDispatcher? = null

  var dispatcher: CoroutineDispatcher
    // Read on use: `Dispatchers.Main` throws where no main dispatcher is installed.
    get() = chosen ?: Dispatchers.Main.immediate
    set(value) {
      chosen = value
    }
}

/** `await` of main-actor work from off the main actor, or a `@MainActor` async member: run there. */
suspend fun <T> mainIsolated(block: suspend () -> T): T = withContext(BloomMain.dispatcher) { block() }

/** `Task.run` started on the main actor: its work runs on the main actor too. */
fun <T> spawnMain(work: suspend (TaskSignal) -> T): TaskHandle<T> {
  val signal = TaskSignal()
  return TaskHandle(signal, bloomTasks.async(BloomMain.dispatcher) { work(signal) })
}
