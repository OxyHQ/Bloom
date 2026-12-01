// The standard library's data externs (stdlib/Bloom/Data.bloom's `extern module "./models"`) on
// Kotlin, as stdlib/Bloom/models.ts writes them over `@oxy.so/bloom-data`: here over the Kotlin data
// layer (`so.oxy.bloom.data`, the port of bloom-data). Data.bloom's handles (`QueryCacheHandle`,
// `QueryHandle`, `QueryRecord`) are `Foreign<"any">`, `Any?` on Kotlin, so each extern takes them
// untyped and casts, as models.ts does.
//
// This file holds the keyed queries' externs that need no renderer. The view hooks
// (`useKeyedQueryState`, `useSelectedQueryState`, `usePagedQueryState`) are Compose's and come with
// Data.bloom compiling on Kotlin; `@Model` stores, sources, actions and `Realtime` come next.
// `queryInstall` shares the cache with an app's react-query client during a port: there is no
// React on Kotlin, so it does nothing. A read's `persists` (a spec's `persists: false`) keeps a key
// out of that client's query persister; Kotlin keeps no query on disk, so it is taken and unused.
package so.oxy.bloom.std

import so.oxy.bloom.data.KeyFilter
import so.oxy.bloom.data.OptimisticRecord
import so.oxy.bloom.data.QueryCache
import so.oxy.bloom.data.QueryHandle
import so.oxy.bloom.data.queryCache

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

/** A key path's field name (`keyName` of models.ts): a nested one's names joined by `.`. */
internal fun <T, V> keyName(path: KeyPath<T, V>?): String? = path?.name
