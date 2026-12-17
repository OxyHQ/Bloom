// A view's async work for the kotlin-compose backend (ADR 0003): a press that waits
// (`.onPress { try await f() }`, which completes after the view leaves) and a `.task`/`.onAppear` effect.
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
 * The scope of a view's handlers (`Task { … }` and a press that waits, `scope.launch { … }`), whose throws are logged. A handler's
 * async work completes, as the language says ("handlers' async closures complete": a save, a like, a sign-out is not cancelled by
 * the view leaving) and as the web and SwiftUI run it: its launches are under a supervisor of their own, never the view's job, so
 * the view leaving does not cancel them, and one that throws is logged and ends alone. They keep the composition's dispatcher and
 * frame clock (an animation a press starts still has one). Work tied to the view's life is `.task { }` (a `LaunchedEffect`).
 * Bound to the view's job, a handler that closed its own sheet first was cancelled at its first suspension: Oxy's account menu's
 * "Sign out" (`close()`, then `Task { await account.signOut() }`) and the sign-in dialog's `didSignIn()` stopped half way on
 * Android, and the app showed the old account, or no profile, until it was restarted.
 */
@Composable @androidx.compose.ui.UiComposable
fun rememberBloomScope(): CoroutineScope {
  val owner = rememberCoroutineScope()
  return remember(owner) { BloomScope(owner) }
}

/** [owner]'s dispatcher and frame clock, with a supervisor that no view's job parents and [BloomAsyncErrors]; made on first use. */
private class BloomScope(private val owner: CoroutineScope) : CoroutineScope {
  override val coroutineContext: CoroutineContext by lazy {
    owner.coroutineContext.minusKey(Job) + SupervisorJob() + BloomAsyncErrors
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

/**
 * Where a failure of a view's effect goes: the nearest `ErrorBoundary`'s (`Controls.kt`), which draws its fallback in the content's
 * place; none outside one, where it is logged as before.
 */
val LocalBoundaryFailure = androidx.compose.runtime.staticCompositionLocalOf<((Throwable) -> Unit)?> { null }

/**
 * `.onAppear { }` and `effect(id:) { }`: the body after the view is drawn, again when `key` changes. A throw goes to the `ErrorBoundary`
 * around the view, as the DOM's effect's does (`reactive.ts`'s catcher); outside one it is logged and the app keeps running. A `.task`
 * is not an effect: its throw is the task's (`bloomCatching`), on the DOM as here.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomEffect(key: Any?, block: suspend CoroutineScope.() -> Unit) {
  val failure = LocalBoundaryFailure.current
  androidx.compose.runtime.LaunchedEffect(key) {
    try {
      block()
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      if (failure != null) failure(e) else logAsyncError(e)
    }
  }
}

@PublishedApi
internal fun logAsyncError(e: Throwable) {
  android.util.Log.w("Bloom", "a view's async work threw", e)
}
