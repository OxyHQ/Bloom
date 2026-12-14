// Data.bloom's view hooks on Compose: the `use…` externs of `extern module "./models"` that a view's
// `@Query`, `@PagedQuery` and `@Query(source)` lower onto, as stdlib/Bloom/models.ts writes them over
// React (`query-hooks.ts`, `hooks.tsx`). Each binds the data layer's reader to the composition, as the
// React hooks bind the same readers to React:
//
// - a keyed reader (`KeyedQueryObserver`) is remembered per call site and given each composition's
//   options; it subscribes when it enters the composition (`DisposableEffect`, React's
//   `useSyncExternalStore`), applies its effects after every composition (`SideEffect`, React's
//   `useEffect` with no deps), and is disposed when it leaves;
// - a change the reader is told of bumps a state the composition reads, so the view recomposes;
// - a `@Model` query listens to its list and to each record it shows, and recomposes when one of them
//   changes, and only then;
// - a keyed reader with `refetchOnScreenFocus` is told each time its screen comes into focus again
//   (`ScreenFocusEffect(initial = false)`, `.onScreenFocus(initial: false)`'s).
//
// The data layer calls a listener once its lock is released, on the thread that changed the data;
// a snapshot state write is safe from any thread. The first hook installs Android's frame clock
// (`Choreographer`) as the data layer's, so `Realtime` and the store's write-behind follow frames.
package so.oxy.bloom.std

import android.view.Choreographer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import java.util.Collections
import java.util.WeakHashMap
import so.oxy.bloom.data.DataRuntime
import so.oxy.bloom.data.Entity
import so.oxy.bloom.data.EntityList
import so.oxy.bloom.data.KeyedQueryObserver
import so.oxy.bloom.data.KeyedQueryOptions
import so.oxy.bloom.data.PagedQueryObserver
import so.oxy.bloom.data.Store
import so.oxy.bloom.data.currentStore
import so.oxy.bloom.ui.ScreenFocusEffect

/** Installs the main thread's `Choreographer` as the data layer's frame clock, once (from a hook, on main). */
private fun ensureFrames() {
  if (DataRuntime.frames != null) return
  val choreographer = Choreographer.getInstance()
  DataRuntime.installFrames { callback ->
    val frame = Choreographer.FrameCallback { callback() }
    choreographer.postFrameCallback(frame)
    ({ choreographer.removeFrameCallback(frame) })
  }
}

/** A number the composition reads, bumped by `subscribe`'s listener while the caller is composed with `keys`. */
@Composable @androidx.compose.ui.UiComposable
private fun useSubscription(vararg keys: Any?, subscribe: (() -> Unit) -> () -> Unit): Int {
  val version = remember { mutableIntStateOf(0) }
  DisposableEffect(*keys) {
    val stop = subscribe { version.intValue++ }
    onDispose { stop() }
  }
  return version.intValue
}

// ---- keyed queries -------------------------------------------------------------------------------
// The options and the state are built as an observation's are (DataExterns.kt's `keyedOptions`, `stateOf`), so a view and a read
// with no view read a key alike.

/** One reader per call site, given this composition's options; its effects follow the composition. */
@Composable @androidx.compose.ui.UiComposable
private fun useKeyedObserver(options: KeyedQueryOptions): KeyedQueryObserver {
  ensureFrames()
  val observer = remember { KeyedQueryObserver(options) }
  observer.setOptions(options)
  useSubscription(observer) { listener ->
    val stop = observer.subscribe(listener)
    ({
      stop()
      observer.dispose()
    })
  }
  SideEffect { observer.sync() }
  ScreenRefetch(observer.refetchesOnScreenFocus) { observer.screenFocused() }
  return observer
}

/**
 * `refetchOnScreenFocus`: each time the screen the view is drawn in comes into focus again (popped back to, its tab chosen again,
 * the app resumed while it is the screen shown; never its first appearance, nor while it is covered), the reader is told.
 */
@Composable @androidx.compose.ui.UiComposable
private fun ScreenRefetch(enabled: Boolean, screenFocused: () -> Unit) {
  if (enabled) ScreenFocusEffect(initial = false) { screenFocused() }
}

@Composable @androidx.compose.ui.UiComposable
internal fun <T> useKeyedQueryState(
  key: List<Any?>,
  fetch: suspend (TaskSignal) -> T,
  enabled: Boolean,
  staleMs: Double?,
  gcMs: Double?,
  retry: Double?,
  intervalMs: Double?,
  refetchOnFocus: Boolean,
  refetchOnScreenFocus: Boolean,
  keepsPrevious: Boolean,
  placeholder: ((T?, List<Any?>?) -> T?)?,
  @Suppress("UNUSED_PARAMETER") persists: Boolean,
): QueryState<T> =
  stateOf(useKeyedObserver(keyedOptions(key, fetch, enabled, staleMs, gcMs, retry, intervalMs, refetchOnFocus, refetchOnScreenFocus, keepsPrevious, placeholder)).view())

@Composable @androidx.compose.ui.UiComposable
internal fun <R, T> useSelectedQueryState(
  key: List<Any?>,
  fetch: suspend (TaskSignal) -> R,
  select: (R) -> T,
  enabled: Boolean,
  staleMs: Double?,
  gcMs: Double?,
  retry: Double?,
  intervalMs: Double?,
  refetchOnFocus: Boolean,
  refetchOnScreenFocus: Boolean,
  keepsPrevious: Boolean,
  @Suppress("UNUSED_PARAMETER") persists: Boolean,
): QueryState<T> =
  stateOf(useKeyedObserver(selectedOptions(key, fetch, select, enabled, staleMs, gcMs, retry, intervalMs, refetchOnFocus, refetchOnScreenFocus, keepsPrevious)).view())

@Composable @androidx.compose.ui.UiComposable
internal fun <T, P> usePagedQueryState(
  key: List<Any?>,
  fetch: suspend (P, TaskSignal) -> T,
  initialPage: P,
  nextPage: (T, List<T>, P, List<P>) -> P?,
  enabled: Boolean,
  staleMs: Double?,
  gcMs: Double?,
  retry: Double?,
  refetchOnFocus: Boolean,
  refetchOnScreenFocus: Boolean,
  @Suppress("UNUSED_PARAMETER") persists: Boolean,
): PagedQueryState<T> {
  ensureFrames()
  val options = pagedOptions(key, fetch, initialPage, nextPage, enabled, staleMs, gcMs, retry, refetchOnFocus, refetchOnScreenFocus)
  val observer = remember { PagedQueryObserver(options) }
  observer.setOptions(options)
  useSubscription(observer) { listener ->
    val stop = observer.subscribe(listener)
    ({
      stop()
      observer.dispose()
    })
  }
  SideEffect { observer.sync() }
  ScreenRefetch(observer.refetchesOnScreenFocus) { observer.screenFocused() }
  return pagedStateOf(observer.view())
}

// ---- @Model stores and sources -----------------------------------------------------------------

/** The models whose durable copy a `@Query` has read (once per model, as models.ts's `loading`). */
private val loadingModels: MutableSet<ModelRecords> = Collections.synchronizedSet(Collections.newSetFromMap(WeakHashMap()))

/** The ids of `list`'s `key` in `store`, recomposing when the list changes. */
@Composable @androidx.compose.ui.UiComposable
private fun useListIds(store: Store, list: EntityList, key: String): List<String> {
  val slot = store.listSlot(list.definition, key, true)!!
  useSubscription(store, slot) { listener -> store.listen(slot, listener) }
  return slot.state?.ids ?: emptyList()
}

/** The records `ids` names, recomposing when one of them changes (and only then). */
@Composable @androidx.compose.ui.UiComposable
private fun useRecords(store: Store, entity: Entity, ids: List<String>): List<Any> {
  useSubscription(store, entity, ids) { listener ->
    val stops = ids.map { id -> store.listen(store.slot(entity.definition, id, true)!!, listener) }
    ({ stops.forEach { it() } })
  }
  return ids.mapNotNull { store.read(entity.definition, it) }
}

/** `@Query`: the model's records, filtered and sorted; the first read of a model reads its durable copy. */
@Suppress("UNCHECKED_CAST")
@Composable @androidx.compose.ui.UiComposable
internal fun <T> useModelQuery(model: Any?, sort: String?, reverse: Boolean, filter: ((T) -> Boolean)?): List<T> {
  ensureFrames()
  val handle = model as ModelRecords
  if (loadingModels.add(handle)) handle.all.load(ALL)
  val store = currentStore()
  var out = useRecords(store, handle.entity, useListIds(store, handle.all, ALL)) as List<T>
  if (filter != null) out = out.filter(filter)
  if (sort != null) out = out.sortedWith(compareBy(sort, reverse))
  return out
}

/** `@Query(T.store, id:)`: one record, recomposing when it changes; `null` while none is held. */
@Suppress("UNCHECKED_CAST")
@Composable @androidx.compose.ui.UiComposable
internal fun <T> useModelRecord(model: Any?, id: String?): T? {
  val handle = model as ModelRecords
  val store = currentStore()
  useSubscription(store, handle, id) { listener ->
    if (id == null) ({}) else store.listen(store.slot(handle.entity.definition, id, true)!!, listener)
  }
  return id?.let { store.read(handle.entity.definition, it) } as T?
}

/** `@Query(source)`: the source's records in its order, read from the server when due. */
@Suppress("UNCHECKED_CAST")
@Composable @androidx.compose.ui.UiComposable
internal fun <T> useSourceQuery(handle: Any?): List<T> {
  ensureFrames()
  val source = handle as SourceRecords
  val store = currentStore()
  DisposableEffect(store, source) {
    val stop = source.source.observe(store, source.name)
    onDispose { stop() }
  }
  return useRecords(store, source.model.entity, useListIds(store, source.source.list, source.name)) as List<T>
}
