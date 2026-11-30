// The part of Concurrency.bloom this program reaches (`TaskSignal`, `sleep(for:)`, `isCancelled`),
// by hand: the Kotlin backend emits Concurrency's extern types (`TaskHandle<T>`, `Pending<T>`,
// `Channel<T>`) as non-generic `Any?` aliases, and the runtime has no `spawn`/`awaitAll`/
// `actorQueue` yet, so the emitted Concurrency.kt does not compile (ADR 0004's finding).
@file:Suppress("unused", "UNUSED_PARAMETER")

package so.oxy.bloom.std

typealias TaskSignal = Any?

suspend fun sleep(`for`: Duration, cancellation: TaskSignal? = null) {
  kotlinx.coroutines.delay(`for`.milliseconds.toLong())
}

fun isCancelled(error: Throwable): Boolean = error is kotlinx.coroutines.CancellationException
