// A view's async work for the kotlin-compose backend (ADR 0003): a press that waits
// (`.onPress { try await f() }`, run in the view's scope) and a `.task`/`.onAppear` effect.
package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope

/**
 * What a view's async work that throws does: it is logged and the app keeps running, as React
 * Native logs a press's or an effect's unhandled rejection. On Android an uncaught throw in a
 * coroutine would end the process.
 */
val BloomAsyncErrors: CoroutineExceptionHandler = CoroutineExceptionHandler { _, e -> logAsyncError(e) }

/** The view's coroutine scope (`scope.launch { … }` for a press that waits), whose throws are logged. */
@Composable
fun rememberBloomScope(): CoroutineScope = rememberCoroutineScope { BloomAsyncErrors }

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

@PublishedApi
internal fun logAsyncError(e: Throwable) {
  android.util.Log.w("Bloom", "a view's async work threw", e)
}
