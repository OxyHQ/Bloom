// A change the server owns, shown at once (`@oxy.so/bloom-data`'s action.ts), as `Mutation.make`
// uses it: `optimistic` runs first and its entity and list writes become this call's layer, held
// over the server's copy; then `run` calls the server. When it returns, the layer is written into
// the server's copy; when it throws, the layer goes (the rollback) and the call throws. Offline, the
// change shows at once and `run` waits for the network. The store is the one in scope when the
// action was called: if it closes first, the call throws `StoreClosedError`.
//
// bloom-data's keyed calls and durable outbox are options `Mutation.make` never sets.
package so.oxy.bloom.data

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Thrown into a call that was waiting for the network when its store closed. */
class StoreClosedError : IllegalStateException("bloom-data: the store closed before the action ran")

class ActionOptions(
  val name: String,
  val optimistic: ((Any?) -> Unit)?,
  val run: suspend (Any?) -> Any?,
)

/** Waits until `ready()` holds, re-checking on every environment event; throws what `stop` gives first. */
private suspend fun waitUntil(ready: () -> Boolean, stop: CompletableDeferred<Throwable>) {
  if (ready()) return
  suspendCancellableCoroutine { continuation ->
    var unsubscribe: () -> Unit = {}
    val done = { unsubscribe() }
    unsubscribe =
      DataEnvironment.subscribe {
        if (ready() && continuation.isActive) {
          done()
          continuation.resume(Unit)
        }
      }
    // A change between the first check and the subscription is not told again.
    if (ready() && continuation.isActive) {
      done()
      continuation.resume(Unit)
    }
    stop.invokeOnCompletion {
      if (continuation.isActive) {
        done()
        continuation.resumeWithException(stop.getCompleted())
      }
    }
    continuation.invokeOnCancellation { done() }
  }
}

/** An action: a call runs its optimistic change, then the server's, and settles or rolls back. */
fun action(options: ActionOptions): suspend (Any?) -> Any? = { argument ->
  val store = currentStore()
  val optimistic = options.optimistic
  val layer = if (optimistic != null) withStore(store) { store.layer { optimistic(argument) } } else null
  val stop = CompletableDeferred<Throwable>()
  val closed = { stop.complete(StoreClosedError()); Unit }
  locked { store.cleanups.add(closed) }
  try {
    if (!DataEnvironment.online) waitUntil({ DataEnvironment.online }, stop)
    if (store.closed) throw StoreClosedError()
    // The answer is written to the store the call was made in, whatever store is active by then.
    val result = withStoreAcross(store) { options.run(argument) }
    store.batch { if (layer != null) store.commitLayer(layer) }
    result
  } catch (error: Throwable) {
    store.batch { if (layer != null) store.dropLayer(layer) }
    throw error
  } finally {
    locked { store.cleanups.remove(closed) }
  }
}
