package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable

/**
 * A view's handle, as a parent holds it: Bloom's `ViewRef<V>` on Kotlin.
 *
 * The parent writes `@State private var field = ViewRef<Field>()`, which the compiler emits as
 * `remember { BloomRef<FieldHandle>() }`, and calls `field?.clear()` as `field.current?.clear()`.
 * The child view `Field`, whose `public func`s make up `FieldHandle`, takes a
 * `ref: BloomRef<FieldHandle>? = null` and fills it with [BindHandle]; a view that forwards its
 * caller's ref (`@Forwarded let ref: ViewRef<Inner>?`) passes the same `BloomRef` on.
 *
 * `current` is not snapshot state, as React's `ref.current` is not: setting it recomposes
 * nothing, and it is read in handlers (`onPress`), not in a body. [Stable] holds because the
 * parent remembers one instance and compares it by identity, so a view taking a ref still skips.
 */
@Stable
class BloomRef<H : Any> {
  var current: H? = null
}

/**
 * Puts [handle] into [ref] while this view is composed, and takes it out when the view leaves
 * (React's `useImperativeHandle`). A ref moved to another view meanwhile keeps that view's handle.
 *
 * [handle] should be remembered (an object whose methods call the view's latest functions through
 * `rememberUpdatedState`), so the effect runs once per ref, not on every recomposition.
 */
@Composable @androidx.compose.ui.UiComposable
fun <H : Any> BindHandle(ref: BloomRef<H>?, handle: H) {
  DisposableEffect(ref, handle) {
    ref?.current = handle
    onDispose {
      if (ref != null && ref.current === handle) ref.current = null
    }
  }
}
