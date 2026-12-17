// The standard library's data externs (stdlib/Bloom/Data.bloom's `extern module "./models"`) on
// Kotlin, as stdlib/Bloom/models.ts writes them over `@oxy.so/bloom-data`: here over the Kotlin data
// layer (`so.oxy.bloom.data`, the port of bloom-data). Data.bloom's handles (`QueryCacheHandle`,
// `QueryHandle`, `QueryRecord`) are `Foreign<"any">`, `Any?` on Kotlin, so each extern takes them
// untyped and casts, as models.ts does.
//
// This file holds the externs that need no renderer: keyed queries and their observations (a read with
// no view, `observeKeyedQuery`), `@Model` stores, sources, actions and `Realtime`. The view hooks
// (`useKeyedQueryState`, `useModelQuery`, `useSourceQuery` …) are Compose's (DataHooks.kt), over the
// same readers and options as the observations here. `queryInstall` shares the cache with an
// app's react-query client during a port: there is no React on Kotlin, so it does nothing. A read's
// `persists` (a spec's `persists: false`) keeps a key out of that client's query persister; Kotlin
// keeps no query on disk, so it is taken and unused.
package so.oxy.bloom.std

import so.oxy.bloom.data.ActionOptions
import so.oxy.bloom.data.Entity
import so.oxy.bloom.data.EntityList
import so.oxy.bloom.data.KeyFilter
import so.oxy.bloom.data.KeyedQueryObserver
import so.oxy.bloom.data.KeyedQueryOptions
import so.oxy.bloom.data.KeyedQueryView
import so.oxy.bloom.data.ListSource
import so.oxy.bloom.data.ListState
import so.oxy.bloom.data.OptimisticRecord
import so.oxy.bloom.data.Page
import so.oxy.bloom.data.PagedQueryObserver
import so.oxy.bloom.data.PagedQueryOptions
import so.oxy.bloom.data.PagedQueryView
import so.oxy.bloom.data.QueryCache
import so.oxy.bloom.data.QueryDefaults
import so.oxy.bloom.data.QueryHandle
import so.oxy.bloom.data.action
import so.oxy.bloom.data.entity
import so.oxy.bloom.data.jsonOf
import so.oxy.bloom.data.list
import so.oxy.bloom.data.locked
import so.oxy.bloom.data.parseJson
import so.oxy.bloom.data.queryCache
import so.oxy.bloom.data.realtime
import so.oxy.bloom.data.source

private fun cacheOf(handle: Any?): QueryCache = handle as QueryCache

internal fun queryCacheShared(): Any? = queryCache

internal suspend fun queryRefetch(handle: Any?) {
  (handle as QueryHandle).refetch().await()
}

internal suspend fun queryLoadMore(handle: Any?) {
  (handle as QueryHandle).loadMore().await()
}

@Suppress("UNCHECKED_CAST")
internal fun <T> queryGet(cache: Any?, key: List<Any?>): T? = cacheOf(cache).get(key) as T?

/** A function value is held as it is, not called as an updater. */
internal fun <T> querySet(cache: Any?, key: List<Any?>, value: T) = cacheOf(cache).set(key, value)

@Suppress("UNCHECKED_CAST")
internal fun <T> queryUpdate(cache: Any?, key: List<Any?>, change: (T?) -> T?) =
  cacheOf(cache).update(key) { old -> change(old as T?) }

@Suppress("UNCHECKED_CAST")
internal fun <T> queryUpdateWhere(cache: Any?, matches: (List<Any?>) -> Boolean, change: (T) -> T?) =
  cacheOf(cache).updateWhere(matches) { old -> change(old as T) }

internal fun queryInvalidate(
  cache: Any?,
  key: List<Any?>?,
  exact: Boolean,
  matches: ((List<Any?>) -> Boolean)?,
  refetch: String,
) = cacheOf(cache).invalidate(KeyFilter(key = key, exact = exact, where = matches), refetch)

internal suspend fun queryRefetchKeys(cache: Any?, key: List<Any?>) = cacheOf(cache).refetch(KeyFilter(key = key))

internal fun queryCancel(cache: Any?, key: List<Any?>) = cacheOf(cache).cancel(KeyFilter(key = key))

internal fun queryRemove(cache: Any?, key: List<Any?>) = cacheOf(cache).remove(KeyFilter(key = key))

@Suppress("UNCHECKED_CAST")
internal suspend fun <T> queryFetch(
  cache: Any?,
  key: List<Any?>,
  fetch: suspend (TaskSignal) -> T,
  staleMs: Double?,
  retry: Double?,
  @Suppress("UNUSED_PARAMETER") persists: Boolean,
): T = cacheOf(cache).fetch(key, { signal -> fetch(signal) }, staleTime = staleMs, retry = retry) as T

internal suspend fun <T> queryPrefetch(
  cache: Any?,
  key: List<Any?>,
  fetch: suspend (TaskSignal) -> T,
  staleMs: Double?,
  retry: Double?,
  @Suppress("UNUSED_PARAMETER") persists: Boolean,
) = cacheOf(cache).prefetch(key, { signal -> fetch(signal) }, staleTime = staleMs, retry = retry)

@Suppress("UNCHECKED_CAST")
internal fun <A> queryPending(cache: Any?, key: List<Any?>): List<A> = cacheOf(cache).pending(key) as List<A>

/** No react-query client on Kotlin: nothing to share the cache with. */
internal fun queryInstall(cache: Any?, client: Any?) {}

/** `QueryCache.configure(…)`: the defaults of every key's readers; a rule (`retryIf`) replaces a count. */
internal fun queryConfigure(
  cache: Any?,
  staleMs: Double?,
  gcMs: Double?,
  retry: Double?,
  retryIf: ((Long, Throwable) -> Boolean)?,
  refetchOnFocus: Boolean?,
  pausesOffline: Boolean?,
) {
  cacheOf(cache).configure(QueryDefaults(staleMs, gcMs, if (retryIf == null) retry else null, retryIf, refetchOnFocus, pausesOffline))
  // A cache that pauses reads offline needs to know the device's network: the data layer follows it from now on (the web's does always).
  if (pausesOffline == true) followNetwork()
}


// ---- a keyed query's options and state, for a view's hook (DataHooks.kt) and an observation ------

@Suppress("UNCHECKED_CAST")
internal fun <T> keyedOptions(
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
): KeyedQueryOptions =
  KeyedQueryOptions(
    key = key,
    fetch = { signal -> fetch(signal) },
    enabled = enabled,
    staleTime = staleMs,
    gcTime = gcMs,
    retry = retry,
    refetchInterval = intervalMs,
    refetchOnFocus = refetchOnFocus,
    refetchOnScreenFocus = refetchOnScreenFocus,
    keepsPrevious = keepsPrevious,
    placeholder = placeholder?.let { give -> { previous, previousKey -> give(previous as T?, previousKey) } },
  )

/** The selector is new on each call, as a React render's is: the reader projects again. */
@Suppress("UNCHECKED_CAST")
internal fun <R, T> selectedOptions(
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
): KeyedQueryOptions =
  KeyedQueryOptions(
    key = key,
    fetch = { signal -> fetch(signal) },
    enabled = enabled,
    staleTime = staleMs,
    gcTime = gcMs,
    retry = retry,
    refetchInterval = intervalMs,
    refetchOnFocus = refetchOnFocus,
    refetchOnScreenFocus = refetchOnScreenFocus,
    select = { raw -> select(raw as R) },
    keepsPrevious = keepsPrevious,
  )

@Suppress("UNCHECKED_CAST")
internal fun <T, P> pagedOptions(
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
): PagedQueryOptions =
  PagedQueryOptions(
    key = key,
    fetch = { page, signal -> fetch(page as P, signal) },
    initialPage = initialPage,
    nextPage = { last, pages, param, params -> nextPage(last as T, pages as List<T>, param as P, params as List<P>) },
    enabled = enabled,
    staleTime = staleMs,
    gcTime = gcMs,
    retry = retry,
    refetchOnFocus = refetchOnFocus,
    refetchOnScreenFocus = refetchOnScreenFocus,
  )

@Suppress("UNCHECKED_CAST")
internal fun <T> stateOf(view: KeyedQueryView): QueryState<T> =
  QueryState(
    view.value as T?,
    view.isLoading,
    view.isStale,
    view.updatedAt?.let { Date(it) },
    view.isFetching,
    view.isRefetching,
    view.error,
    view.isPlaceholder,
    view.isPaused,
    view.handle,
  )

@Suppress("UNCHECKED_CAST")
internal fun <T> pagedStateOf(view: PagedQueryView): PagedQueryState<T> {
  val query = view.query
  return PagedQueryState(
    view.pages as List<T>,
    view.pageParams,
    view.hasMore,
    view.isLoadingMore,
    query.isLoading,
    query.isStale,
    query.updatedAt?.let { Date(it) },
    query.isFetching,
    query.isRefetching,
    query.error,
    query.isPlaceholder,
    query.isPaused,
    view.handle,
  )
}

// ---- observations: a query read with no view (`observeKeyedQuery`, `QueryObservation`) ----------

/** What an observation holds: its reader, how new arguments reach it, its state now, and its end. */
internal class QueryObservationRecord(
  val update: (Any?) -> Unit,
  val view: () -> Any?,
  val dispose: () -> Unit,
)

/** A reader subscribed to `onChange` and synced, as a view's hook is once composed. */
private fun observe(
  subscribe: (() -> Unit) -> () -> Unit,
  sync: () -> Unit,
  close: () -> Unit,
  setOptions: (Any?) -> Unit,
  view: () -> Any?,
  onChange: () -> Unit,
): Any? {
  val stop = subscribe(onChange)
  sync()
  return QueryObservationRecord(
    update = { options ->
      setOptions(options)
      sync()
    },
    view = view,
    dispose = {
      stop()
      close()
    },
  )
}

private fun observationOf(handle: Any?): QueryObservationRecord = handle as QueryObservationRecord

internal fun <T> keyedQueryObserve(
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
  onChange: () -> Unit,
): Any? {
  val observer = KeyedQueryObserver(keyedOptions(key, fetch, enabled, staleMs, gcMs, retry, intervalMs, refetchOnFocus, refetchOnScreenFocus, keepsPrevious, placeholder))
  return observe(observer::subscribe, { observer.sync() }, { observer.dispose() }, { observer.setOptions(it as KeyedQueryOptions) }, { stateOf<T>(observer.view()) }, onChange)
}

internal fun <T> keyedQueryReobserve(
  observation: Any?,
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
) = observationOf(observation).update(keyedOptions(key, fetch, enabled, staleMs, gcMs, retry, intervalMs, refetchOnFocus, refetchOnScreenFocus, keepsPrevious, placeholder))

internal fun <R, T> selectedQueryObserve(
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
  onChange: () -> Unit,
): Any? {
  val observer = KeyedQueryObserver(selectedOptions(key, fetch, select, enabled, staleMs, gcMs, retry, intervalMs, refetchOnFocus, refetchOnScreenFocus, keepsPrevious))
  return observe(observer::subscribe, { observer.sync() }, { observer.dispose() }, { observer.setOptions(it as KeyedQueryOptions) }, { stateOf<T>(observer.view()) }, onChange)
}

internal fun <R, T> selectedQueryReobserve(
  observation: Any?,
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
) = observationOf(observation).update(selectedOptions(key, fetch, select, enabled, staleMs, gcMs, retry, intervalMs, refetchOnFocus, refetchOnScreenFocus, keepsPrevious))

internal fun <T, P> pagedQueryObserve(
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
  onChange: () -> Unit,
): Any? {
  val observer = PagedQueryObserver(pagedOptions(key, fetch, initialPage, nextPage, enabled, staleMs, gcMs, retry, refetchOnFocus, refetchOnScreenFocus))
  return observe(observer::subscribe, { observer.sync() }, { observer.dispose() }, { observer.setOptions(it as PagedQueryOptions) }, { pagedStateOf<T>(observer.view()) }, onChange)
}

internal fun <T, P> pagedQueryReobserve(
  observation: Any?,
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
) = observationOf(observation).update(pagedOptions(key, fetch, initialPage, nextPage, enabled, staleMs, gcMs, retry, refetchOnFocus, refetchOnScreenFocus))

@Suppress("UNCHECKED_CAST")
internal fun <S> queryObservationState(observation: Any?): S = observationOf(observation).view() as S

internal fun queryObservationDispose(observation: Any?) = observationOf(observation).dispose()

internal fun <A> queryMutationStarted(cache: Any?, key: List<Any?>, input: A): () -> Unit =
  cacheOf(cache).mutationStarted(key, input)

internal fun queryOptimistic(cache: Any?, change: () -> Unit): Any? = cacheOf(cache).optimistic(change)

internal fun queryRollback(cache: Any?, record: Any?) = cacheOf(cache).rollback(record as OptimisticRecord)

// ---- @Model stores ---------------------------------------------------------------------------

/** The key of the list of every record a model holds. */
internal const val ALL = "all"

/** A `@Model` type's records: its entity and the list of every id (Data.bloom's `ModelHandle<T>`). */
class ModelRecords internal constructor(
  val name: String,
  val key: KeyPath<Any?, String>,
  val entity: Entity,
  val all: EntityList,
  /** Whether the index (`all`) is persisted: read back before its first change. */
  val persist: Boolean,
)

/** The key paths named so far, by name: what a sort by name reads a struct's field with. */
private val keyPaths = HashMap<String, KeyPath<*, *>>()

@Suppress("UNCHECKED_CAST")
internal fun <T> modelRegister(
  name: String,
  key: KeyPath<T, String>,
  persist: Boolean,
  encode: ((T) -> String)?,
  decode: ((String) -> T?)?,
): Any? {
  val field = key as KeyPath<Any?, String>
  locked { keyPaths[field.name] = field }
  // A `Codable` model's coder writes its records to the durable copy and reads them back; without one, JSON-shaped records are.
  val write: (Any) -> String? = if (encode != null) { record -> encode(record as T) } else ::jsonOf
  val read: (String) -> Any? = decode ?: ::parseJson
  val records =
    entity(name, id = { record -> field.get(record)?.toString() }, persist = persist, expires = false, encode = write, decode = read)
  val all = list("$name.all", records, persist)
  return ModelRecords(name, field, records, all, persist)
}

private fun modelOf(handle: Any?): ModelRecords = handle as ModelRecords

private fun idOf(model: ModelRecords, record: Any?): String = model.key.get(record).toString()

@Suppress("UNCHECKED_CAST")
internal fun <T> modelGet(model: Any?, id: String): T? = modelOf(model).entity.get(id) as T?

/**
 * Changes the model's index (`all`) once it holds its stored ids: a persisted index not read yet is
 * read first (a first insert on a cold start would otherwise replace it with its own ids).
 */
private fun changeAll(model: ModelRecords, change: () -> Unit) {
  val apply = {
    if (model.all.get(ALL) == null) model.all.set(ALL) { ListState(ids = emptyList(), origin = "local") }
    change()
  }
  if (model.all.get(ALL) != null || !model.persist) {
    apply()
    return
  }
  model.all.load(ALL).invokeOnCompletion { apply() }
}

/** Lists `ids` in the model's index, once each. */
private fun joinAll(model: ModelRecords, ids: List<String>) {
  if (ids.isNotEmpty()) changeAll(model) { model.all.insert(ALL, ids) }
}

/** Stores `records` (replacing held ones with the same key), each listed once. */
internal fun <T> modelInsert(model: Any?, records: List<T>) {
  val handle = modelOf(model)
  handle.entity.put(records.map { it as Any })
  joinAll(handle, records.map { idOf(handle, it) })
}

@Suppress("UNCHECKED_CAST")
internal fun <T> modelUpdate(model: Any?, id: String, change: (T) -> T): Boolean =
  modelOf(model).entity.update(id) { current -> change(current as T) }

internal fun modelDelete(model: Any?, id: String): Boolean {
  val handle = modelOf(model)
  changeAll(handle) { handle.all.remove(ALL, listOf(id)) }
  return handle.entity.remove(id)
}

/** Every held record, in insertion order. */
@Suppress("UNCHECKED_CAST")
internal fun <T> modelAll(model: Any?): List<T> {
  val handle = modelOf(model)
  val ids = handle.all.get(ALL)?.ids ?: emptyList()
  return ids.mapNotNull { handle.entity.get(it) as T? }
}

/** Reads the model's records from the durable copy (once, at a screen's open). */
internal suspend fun modelLoad(model: Any?) {
  modelOf(model).all.load(ALL).await()
}

/** Sort keys: numbers, strings, Booleans, a `Date` or `Duration` (by milliseconds), a map of one number. */
private fun sortValue(value: Any?): Any? =
  when (value) {
    is Date -> value.milliseconds
    is Duration -> value.milliseconds
    is Number -> value.toDouble()
    is Map<*, *> -> value.values.singleOrNull()?.let { if (it is Number) it.toDouble() else value } ?: value
    else -> value
  }

/** The value `key` (a `keyName`) names in `record`: a map's by each name, a struct's by its key path. */
internal fun fieldAt(record: Any?, key: String): Any? {
  if (record !is Map<*, *>) {
    @Suppress("UNCHECKED_CAST")
    val path = locked { keyPaths[key] } as KeyPath<Any?, Any?>?
    return path?.get(record)
  }
  var at: Any? = record
  for (name in key.split('.')) at = (at as? Map<*, *>)?.get(name)
  return at
}

/** The order of `key`'s values, as `<` orders them in JavaScript; `reverse` turns it round. */
internal fun compareBy(key: String, reverse: Boolean): Comparator<Any?> =
  Comparator { a, b ->
    val x = sortValue(fieldAt(a, key))
    val y = sortValue(fieldAt(b, key))
    val order =
      when {
        x is Double && y is Double -> x.compareTo(y).coerceIn(-1, 1)
        x is String && y is String -> x.compareTo(y).coerceIn(-1, 1)
        x is Boolean && y is Boolean -> x.compareTo(y)
        else -> 0
      }
    if (reverse) -order else order
  }

// ---- sources -----------------------------------------------------------------------------------

/** A server list of a model's records (Data.bloom's `SourceHandle<T>`, `Source.make`'s). */
class SourceRecords internal constructor(val model: ModelRecords, val name: String, val source: ListSource)

/** A server list of `model`'s records, one page per `load(cursor)`, kept on disk too. */
internal fun <T> sourceMake(model: Any?, name: String, load: suspend (String?, TaskSignal) -> SourcePage<T>): Any? {
  val handle = modelOf(model)
  val pages = list("${handle.name}.$name", handle.entity, persist = true)
  val made =
    source(pages) { cursor, signal ->
      val page = load(cursor, signal)
      // A page's records are the model's too: `all` (an `@Query` of the model) lists them.
      joinAll(handle, page.items.map { idOf(handle, it) })
      Page(page.items.map { it as Any }, page.next)
    }
  return SourceRecords(handle, name, made)
}

internal suspend fun sourceRefresh(handle: Any?) {
  val source = handle as SourceRecords
  source.source.refresh(source.name).await()
}

internal suspend fun sourceMore(handle: Any?) {
  val source = handle as SourceRecords
  source.source.more(source.name).await()
}

// ---- actions -----------------------------------------------------------------------------------

/** An action (`Mutation.make`'s): its call settles the optimistic change or rolls it back. */
class ActionHandle internal constructor(internal val call: suspend (Any?) -> Any?)

@Suppress("UNCHECKED_CAST")
internal fun <A, R> actionMake(name: String, optimistic: ((A) -> Unit)?, perform: suspend (A) -> R): Any? =
  ActionHandle(
    action(
      ActionOptions(
        name = name,
        optimistic = optimistic?.let { change -> { argument: Any? -> change(argument as A) } },
        run = { argument -> perform(argument as A) },
      ),
    ),
  )

/** A call of the action that gives its result or throws (its rollback done). */
@Suppress("UNCHECKED_CAST")
internal suspend fun <A, R> actionCall(handle: Any?, argument: A): R = (handle as ActionHandle).call(argument) as R

// ---- realtime ----------------------------------------------------------------------------------

/** Writes a socket's events into the models, batched per frame; returns the unsubscribe. */
internal fun realtimeListen(socket: Any?, handlers: Map<String, (Any?) -> Unit>): () -> Unit =
  realtime(socket as so.oxy.bloom.data.EventSocket, handlers)

/** A key path's field name (`keyName` of models.ts): a nested one's names joined by `.`. */
internal fun <T, V> keyName(path: KeyPath<T, V>?): String? {
  if (path == null) return null
  locked { keyPaths[path.name] = path }
  return path.name
}
