// `@MainActor` (Swift's global actor) on Kotlin: a `@MainActor` class's state, and a
// `@MainActor` function's work, are confined to one thread, the main one. Code isolated there
// calls them in place; an `await` from anywhere else runs them here (`mainIsolated`), and a
// `Task.run` started on the main actor runs its work here too (`spawnMain`), as Swift's
// `Task { }` inherits its actor. Where that is, `BloomMain.dispatcher`, is in Std.kt.
package so.oxy.bloom.std

import kotlinx.coroutines.async
import kotlinx.coroutines.withContext

/** `await` of main-actor work from off the main actor, or a `@MainActor` async member: run there. */
suspend fun <T> mainIsolated(block: suspend () -> T): T = withContext(BloomMain.dispatcher) { block() }

/** `Task.run` started on the main actor: its work runs on the main actor too. */
fun <T> spawnMain(work: suspend (TaskSignal) -> T): TaskHandle<T> {
  val signal = TaskSignal()
  return TaskHandle(signal, bloomTasks.async(BloomMain.dispatcher) { work(signal) })
}
