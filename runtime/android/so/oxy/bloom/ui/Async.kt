// A view's async work for the kotlin-compose backend (ADR 0003): a press that waits
// (`.onPress { try await f() }`, run in the view's scope) and a `.task`/`.onAppear` effect.
package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlin.coroutines.CoroutineContext

/**
 * What a view's async work that throws does: it is logged and the app keeps running, as React
 * Native logs a press's or an effect's unhandled rejection. On Android an uncaught throw in a
 * coroutine would end the process.
 */
val BloomAsyncErrors: CoroutineExceptionHandler = CoroutineExceptionHandler { _, e -> logAsyncError(e) }

/**
 * The view's coroutine scope (`scope.launch { … }` for a press that waits), whose throws are logged.
 * Its launches are children of a supervisor under the view's own scope: one that throws is logged
 * and ends alone. A plain child's throw would cancel the view's scope and, through it, the
 * composition's effects, so the screen stopped recomposing after the first throwing press (seen on
 * the Pixel 8a). The view leaving still cancels them all.
 */
@Composable @androidx.compose.ui.UiComposable
fun rememberBloomScope(): CoroutineScope {
  val owner = rememberCoroutineScope()
  return remember(owner) { BloomScope(owner) }
}

/** [owner]'s context with a supervisor of its own and [BloomAsyncErrors], made on first use. */
private class BloomScope(private val owner: CoroutineScope) : CoroutineScope {
  override val coroutineContext: CoroutineContext by lazy {
    val parent = owner.coroutineContext
    parent + SupervisorJob(parent[Job]) + BloomAsyncErrors
  }
}

/**
 * A `.task`/`.onAppear` effect's body: a throw is logged, not rethrown (React's effect rejection).
 * Cancellation (the view leaving, the task's `id` changing) still ends it.
 */
inline fun bloomCatching(block: () -> Unit) {
  try {
    block()
  } catch (e: CancellationException) {
    throw e
  } catch (e: Exception) {
    logAsyncError(e)
  }
}

/**
 * `.task(id: v)`: the effect, restarted (the old one cancelled) when `v` changes, `v` read here, in a scope of its own: a state the id
 * reads (the page in front of a pager, `current`) recomposes this effect alone when it changes, not the whole view that declares it.
 * Read in the view's body, as `LaunchedEffect(v)` read it, Clips recomposed its whole screen (7 ms on the Pixel) at every page change.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomTask(id: () -> Any?, block: suspend CoroutineScope.() -> Unit) {
  androidx.compose.runtime.LaunchedEffect(id(), block = block)
}

@PublishedApi
internal fun logAsyncError(e: Throwable) {
  android.util.Log.w("Bloom", "a view's async work threw", e)
}
