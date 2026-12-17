// The readers of keyed queries with no renderer (`@oxy.so/bloom-data`'s query-observer.ts): what a
// `@Query(key:)` or a `@PagedQuery` keeps between draws. Compose's hooks (std/DataHooks.kt) wrap
// these as React's hooks and the DOM renderer wrap the TS ones, so every renderer reads a key with
// the same semantics:
//
// - `setOptions(options)` each draw (a closure written in a view is new on every one); `sync()`
//   after it applies what changed (the key, `enabled`, `staleTime`, the interval, focus);
// - `subscribe(listener)` hears every change of the key's state, and holds the key while
//   subscribed (its fetch is cancelled when the last reader leaves, `QueryCache.observe`'s rule);
// - `view()` is the state a view draws, read when it is told.
package so.oxy.bloom.data

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import so.oxy.bloom.std.TaskSignal

/** What `@Query(key:)` lowers onto: a key, its fetch and react-query's options, by Bloom's names. */
data class KeyedQueryOptions(
  val key: QueryKey,
  val fetch: QueryFetch,
  /** Default true: a disabled query reads nothing (its value is what the cache holds). */
  val enabled: Boolean = true,
  val staleTime: Double? = null,
  val gcTime: Double? = null,
  val retry: Double? = null,
  /** Milliseconds between reads while observed; 0 or none for never. */
  val refetchInterval: Double? = null,
  /** Default true: coming to the front (or back online) reads a stale value again. */
  val refetchOnFocus: Boolean = true,
  /**
   * Default false: the screen showing the reader in front again (popped back to, its tab chosen again, the app resumed while it is
   * the screen shown; never its first appearance) reads a stale value again ([KeyedQueryObserver.screenFocused]).
   */
  val refetchOnScreenFocus: Boolean = false,
  /** A pure projection of the raw value; the cache keeps the raw one. */
  val select: ((Any?) -> Any?)? = null,
  /** Shows the previous key's value while the new key's first read is in flight. */
  val keepsPrevious: Boolean = false,
  /** The value to show before the key's first answer, from the previous key's. */
  val placeholder: ((Any?, QueryKey?) -> Any?)? = null,
  /** The cache to read (tests); default the app's one. */
  val cache: QueryCache? = null,
)

/** A `@Query`'s value: `QueryState<T>` in Bloom, the same fields. */
data class KeyedQueryView(
  val value: Any?,
  val isLoading: Boolean,
  val isStale: Boolean,
  /** When the value was read, in ms since 1970 (`null` before the first answer). */
  val updatedAt: Double?,
  val isFetching: Boolean,
  val isRefetching: Boolean,
  val error: Throwable?,
  val isPlaceholder: Boolean,
  val handle: QueryHandle,
  /** A read is due but waits for the network (`pausesOffline`): react-query's `fetchStatus: 'paused'`. */
  val isPaused: Boolean = false,
)

/** What `QueryState.refetch()` and `PagedQueryState.loadMore()` call. */
interface QueryHandle {
  fun refetch(): Deferred<Any?>

  fun loadMore(): Deferred<Any?> = CompletableDeferred<Any?>(value = null)
}

/** The options whose change re-applies the reader's effects (a fetch, the interval, focus). */
private data class Applied(
  val cache: QueryCache,
  val hash: String,
  val enabled: Boolean,
  val staleTime: Double,
  val interval: Double,
  val onFocus: Boolean,
)

private class Observed(val cache: QueryCache, val hash: String, val reader: QueryReader, val stop: () -> Unit)

private class Selected(val raw: Any?, val select: (Any?) -> Any?, val value: Any?)

private class Previous(val hash: String, val key: QueryKey, val value: Any?)

class KeyedQueryObserver(options: KeyedQueryOptions) {
  private var options: KeyedQueryOptions = options
  private val listeners = LinkedHashSet<() -> Unit>()
  private var observed: Observed? = null
  private var applied: Applied? = null
  private var interval: (() -> Unit)? = null
  private var focus: Pair<QueryCache, () -> Unit>? = null
  private var selected: Selected? = null
  private var previous: Previous? = null
  private val tell: () -> Unit = { for (listener in locked { listeners.toList() }) listener() }

  /** Stable: a view keeps it across draws (`handle.refetch`). */
  val handle: QueryHandle =
    object : QueryHandle {
      override fun refetch(): Deferred<Any?> = run(true)
    }

  /** The latest draw's options. */
  fun setOptions(options: KeyedQueryOptions) = locked {
    this.options = options
    // The key held keeps a fetch bound to it: a new key's fetch reaches the cache at `sync()`.
    val observed = this.observed
    if (observed != null && !observeChanged()) {
      observed.reader.fetch = options.fetch
      observed.reader.enabled = options.enabled
    }
  }

  val cache: QueryCache get() = options.cache ?: queryCache

  val hash: String get() = hashKey(options.key)

  /** Hears the key's changes, and holds the key, until the returned stop. */
  fun subscribe(listener: () -> Unit): () -> Unit = locked {
    listeners.add(listener)
    observe()
    return {
      locked {
        listeners.remove(listener)
        if (listeners.isEmpty()) unobserve()
      }
    }
  }

  /** The key's state now: a new value on each change. */
  fun state(): QueryEntryState = cache.state(options.key)

  /**
   * Applies the options to the reader's effects: holds the new key, reads it when it is missing or
   * stale, and keeps the interval and focus reads on the current options. Call after each
   * `setOptions`, once drawn.
   */
  fun sync() = locked {
    if (listeners.isNotEmpty() && observeChanged()) {
      unobserve()
      observe()
      // The new key's state may differ from what the listener last read.
      tell()
    }
    val now =
      Applied(
        cache = cache,
        hash = hash,
        enabled = options.enabled,
        staleTime = options.staleTime ?: cache.defaults.staleTime ?: 0.0,
        interval = options.refetchInterval ?: 0.0,
        onFocus = options.refetchOnFocus,
      )
    val was = applied
    applied = now
    val keyChanged = was == null || was.cache !== now.cache || was.hash != now.hash
    if (keyChanged || was!!.enabled != now.enabled || was.staleTime != now.staleTime) readIfDue(now)
    if (keyChanged || was!!.enabled != now.enabled || was.interval != now.interval) restartInterval(now)
    if (keyChanged || was!!.enabled != now.enabled || was.onFocus != now.onFocus || was.staleTime != now.staleTime) {
      restartFocus(now)
    }
  }

  /** Stops the reader's effects (a view left); a later `sync()` applies them again. */
  fun dispose() = locked {
    interval?.invoke()
    interval = null
    focus?.let { (cache, listener) -> cache.focusListeners.remove(listener) }
    focus = null
    applied = null
    if (listeners.isEmpty()) unobserve()
  }

  /** Whether the binding watches the reader's screen for [screenFocused] (`refetchOnScreenFocus`). */
  val refetchesOnScreenFocus: Boolean get() = options.refetchOnScreenFocus

  /**
   * The screen showing the reader is in front again (never its first appearance): with `refetchOnScreenFocus`, a stale value of
   * an enabled key is read again, as coming to the front reads it (`refetchOnFocus`); a fresh one, or a read in flight, stays.
   */
  fun screenFocused() = locked {
    val now = applied ?: return@locked
    if (!now.enabled || !options.refetchOnScreenFocus || !DataEnvironment.online) return@locked
    val key = options.key
    if (!now.cache.state(key).fetching && now.cache.isStale(key, now.staleTime)) run(false)
  }

  /** What a view draws: the value (selected, or a placeholder) and the state of its reads. */
  fun view(): KeyedQueryView = kotlin.run {
    val options = options
    val state = state()
    val hash = hash
    val staleTime = options.staleTime ?: cache.defaults.staleTime ?: 0.0
    var value: Any? = null
    if (state.hasData) {
      val select = options.select
      val selected = selected
      value =
        when {
          select == null -> state.data
          selected != null && selected.raw === state.data && selected.select === select -> selected.value
          else -> select(state.data).also { this.selected = Selected(state.data, select, it) }
        }
    }
    var isPlaceholder = false
    if (state.hasData) {
      previous = Previous(hash, options.key, value)
    } else {
      val before = previous?.takeIf { it.hash != hash }
      val placeholder = options.placeholder
      if (placeholder != null) {
        value = placeholder(before?.value, before?.key)
        isPlaceholder = value != null
      } else if (options.keepsPrevious && before != null) {
        value = before.value
        isPlaceholder = true
      }
    }
    KeyedQueryView(
      value = value,
      // The first read is due or in flight: not once it failed for good (until read again).
      isLoading = !state.hasData && !isPlaceholder && (state.fetching || state.error == null),
      isStale = !state.hasData || state.invalidated || dataNow() - state.updatedAt >= staleTime,
      updatedAt = if (state.hasData) state.updatedAt else null,
      // A paused read is not fetching (react-query's `fetchStatus` is `paused`, not `fetching`).
      isFetching = state.fetching && !state.paused,
      isRefetching = state.fetching && !state.paused && state.hasData,
      error = state.error,
      isPlaceholder = isPlaceholder,
      handle = handle,
      isPaused = state.paused,
    )
  }

  private fun run(force: Boolean): Deferred<Any?> {
    val options = options
    return cache.run(options.key, options.fetch, retry = options.retry, gcTime = options.gcTime, force = force)
  }

  private fun readIfDue(now: Applied) {
    if (!now.enabled) return
    val key = options.key
    if (!cache.state(key).fetching && cache.isStale(key, now.staleTime)) run(false)
  }

  private fun restartInterval(now: Applied) {
    interval?.invoke()
    interval = null
    if (!now.enabled || now.interval <= 0) return
    // `setInterval`: each tick schedules the next, until the stop.
    var cancel: () -> Unit = {}
    var stopped = false
    fun tick() {
      cancel =
        DataRuntime.clock.schedule(now.interval) {
          if (stopped) return@schedule
          tick()
          locked { run(false) }
        }
    }
    tick()
    interval = {
      stopped = true
      cancel()
    }
  }

  private fun restartFocus(now: Applied) {
    focus?.let { (cache, listener) -> cache.focusListeners.remove(listener) }
    focus = null
    if (!now.enabled || !now.onFocus) return
    val listener = {
      locked {
        if (DataEnvironment.online && now.cache.isStale(options.key, now.staleTime)) run(false)
      }
      Unit
    }
    now.cache.focusListeners.add(listener)
    focus = now.cache to listener
  }

  private fun observeChanged(): Boolean {
    val observed = observed ?: return true
    return observed.cache !== cache || observed.hash != hash
  }

  private fun observe() {
    if (observed != null && !observeChanged()) return
    unobserve()
    val cache = cache
    val reader = QueryReader(options.fetch, options.enabled)
    val stop = cache.observe(options.key, tell, reader)
    observed = Observed(cache, hash, reader, stop)
  }

  private fun unobserve() {
    observed?.stop?.invoke()
    observed = null
  }
}

/** `InfiniteData`'s shape, which TanStack stores and Bloom's `Paged<T>` is. */
data class PagedValue(val pages: List<Any?>, val pageParams: List<Any?>)

data class PagedQueryOptions(
  val key: QueryKey,
  val fetch: suspend (Any?, TaskSignal) -> Any?,
  val initialPage: Any?,
  /** The page after `last`, or `null` when `last` is the last. */
  /** The next page's parameter from the last page, every page, the last page's parameter and every page's (TanStack Query's
   *  `getNextPageParam`), or `null` after the last page. */
  val nextPage: (Any?, List<Any?>, Any?, List<Any?>) -> Any?,
  val enabled: Boolean = true,
  val staleTime: Double? = null,
  val gcTime: Double? = null,
  val retry: Double? = null,
  val refetchOnFocus: Boolean = true,
  val refetchOnScreenFocus: Boolean = false,
  val cache: QueryCache? = null,
)

data class PagedQueryView(
  val query: KeyedQueryView,
  val pages: List<Any?>,
  val pageParams: List<Any?>,
  val hasMore: Boolean,
  val isLoadingMore: Boolean,
  val handle: QueryHandle,
)

/**
 * `@PagedQuery(key:, initialPage:, nextPage:)`'s reader: the key's pages, the first read when
 * missing or stale, the next by `loadMore()`. A refetch reads again as many pages as are held.
 */
class PagedQueryObserver(options: PagedQueryOptions) {
  private var options: PagedQueryOptions = options
  private val keyed: KeyedQueryObserver = KeyedQueryObserver(keyedOptions())

  val handle: QueryHandle =
    object : QueryHandle {
      override fun refetch(): Deferred<Any?> = keyed.handle.refetch()

      override fun loadMore(): Deferred<Any?> = this@PagedQueryObserver.loadMore()
    }

  fun setOptions(options: PagedQueryOptions) = locked {
    this.options = options
    keyed.setOptions(keyedOptions())
  }

  /** Hears the key's changes (a page in flight included) and holds the key. */
  fun subscribe(listener: () -> Unit): () -> Unit = keyed.subscribe(listener)

  fun state(): QueryEntryState = keyed.state()

  /** Whether a next page is in flight for the key. */
  fun loading(): Boolean = cache.besideFlight(options.key) != null

  fun sync() = keyed.sync()

  val refetchesOnScreenFocus: Boolean get() = keyed.refetchesOnScreenFocus

  /** The screen showing the reader is in front again: with `refetchOnScreenFocus`, every page held is read again when stale. */
  fun screenFocused() = keyed.screenFocused()

  fun dispose() = keyed.dispose()

  fun view(): PagedQueryView = kotlin.run {
    val query = keyed.view()
    val value = query.value as PagedValue?
    val pages = value?.pages ?: emptyList()
    val pageParams = value?.pageParams ?: emptyList()
    val next = if (pages.isEmpty()) null else options.nextPage(pages.last(), pages, pageParams.lastOrNull(), pageParams)
    PagedQueryView(
      query = query,
      pages = pages,
      pageParams = pageParams,
      hasMore = next != null,
      isLoadingMore = loading(),
      handle = handle,
    )
  }

  private val cache: QueryCache get() = options.cache ?: queryCache

  private fun keyedOptions(): KeyedQueryOptions {
    val options = options
    // Bound to these options' key: a refetch of this key never reads another's pages.
    val fetch: QueryFetch = { signal -> fetchAll(options, signal) }
    return KeyedQueryOptions(
      key = options.key,
      fetch = fetch,
      enabled = options.enabled,
      staleTime = options.staleTime,
      gcTime = options.gcTime,
      retry = options.retry,
      refetchOnFocus = options.refetchOnFocus,
      refetchOnScreenFocus = options.refetchOnScreenFocus,
      cache = options.cache,
    )
  }

  /** Every page held, read again in order (one page the first time). */
  private suspend fun fetchAll(options: PagedQueryOptions, signal: TaskSignal): PagedValue {
    val held = (options.cache ?: queryCache).get(options.key) as PagedValue?
    val count = maxOf(1, held?.pages?.size ?: 0)
    val pages = ArrayList<Any?>()
    val pageParams = ArrayList<Any?>()
    var param: Any? = options.initialPage
    var i = 0
    while (i < count && (i == 0 || param != null)) {
      val page = options.fetch(param, signal)
      pages.add(page)
      pageParams.add(param)
      param = options.nextPage(page, pages.toList(), param, pageParams.toList())
      i++
    }
    return PagedValue(pages, pageParams)
  }

  /**
   * Reads the next page, one at a time for every reader of the key: the key's request beside its
   * read (`QueryCache.runBeside`), aborted with it and its answer dropped then.
   */
  private fun loadMore(): Deferred<Any?> = locked {
    val cache = cache
    val options = options
    cache.besideFlight(options.key)?.let { return it }
    val held = cache.get(options.key) as PagedValue?
    val tail = held?.pages?.lastOrNull()
    if (held == null || held.pages.isEmpty()) return CompletableDeferred<Any?>(value = null)
    val param = options.nextPage(tail, held.pages, held.pageParams.lastOrNull(), held.pageParams)
      ?: return CompletableDeferred<Any?>(value = null)
    cache.runBeside(options.key, { signal -> options.fetch(param, signal) }) { page ->
      cache.update(options.key) { old ->
        (old as PagedValue?)?.let { PagedValue(it.pages + listOf(page), it.pageParams + listOf(param)) }
      }
    }
  }
}
