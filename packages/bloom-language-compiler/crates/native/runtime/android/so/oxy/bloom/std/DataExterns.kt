// The standard library's data externs (stdlib/Bloom/Data.bloom's `extern module "./models"`) on
// Kotlin, as stdlib/Bloom/models.ts writes them over `@oxy.so/bloom-data`: here over the Kotlin data
// layer (`so.oxy.bloom.data`, the port of bloom-data). Data.bloom's handles (`QueryCacheHandle`,
// `QueryHandle`, `QueryRecord`) are `Foreign<"any">`, `Any?` on Kotlin, so each extern takes them
// untyped and casts, as models.ts does.
//
// This file holds the externs that need no renderer: keyed queries, `@Model` stores, sources,
// actions and `Realtime`. The view hooks (`useKeyedQueryState`, `useModelQuery`, `useSourceQuery` …)
// are Compose's and come with Data.bloom compiling on Kotlin. `queryInstall` shares the cache with an
// app's react-query client during a port: there is no React on Kotlin, so it does nothing. A read's
// `persists` (a spec's `persists: false`) keeps a key out of that client's query persister; Kotlin
// keeps no query on disk, so it is taken and unused.
package so.oxy.bloom.std

import so.oxy.bloom.data.ActionOptions
import so.oxy.bloom.data.Entity
import so.oxy.bloom.data.EntityList
import so.oxy.bloom.data.KeyFilter
import so.oxy.bloom.data.ListSource
import so.oxy.bloom.data.ListState
import so.oxy.bloom.data.OptimisticRecord
import so.oxy.bloom.data.Page
import so.oxy.bloom.data.QueryCache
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

internal fun <A> queryMutationStarted(cache: Any?, key: List<Any?>, input: A): () -> Unit =
  cacheOf(cache).mutationStarted(key, input)

internal fun queryOptimistic(cache: Any?, change: () -> Unit): Any? = cacheOf(cache).optimistic(change)

internal fun queryRollback(cache: Any?, record: Any?) = cacheOf(cache).rollback(record as OptimisticRecord)

// ---- @Model stores ---------------------------------------------------------------------------

/** The key of the list of every record a model holds. */
private const val ALL = "all"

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

/**
 * Registers the model `name`, keyed by `key`. `encode`/`decode` are a `Codable` model's codec
 * (Data.bloom's `modelStore(…, codec:)`): how its struct records are written to the durable copy and
 * read back. With none, a record is stored as JSON-shaped data, so a struct stays in memory only.
 */
@Suppress("UNCHECKED_CAST")
internal fun <T> modelRegister(
  name: String,
  key: KeyPath<T, String>,
  persist: Boolean,
  encode: ((T) -> String)? = null,
  decode: ((String) -> T?)? = null,
): Any? {
  val field = key as KeyPath<Any?, String>
  locked { keyPaths[field.name] = field }
  val records =
    entity(
      name,
      id = { record -> field.get(record)?.toString() },
      persist = persist,
      expires = false,
      encode = if (encode != null) { record -> encode(record as T) } else ::jsonOf,
      decode = if (decode != null) { text -> decode(text) } else ::parseJson,
    )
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
