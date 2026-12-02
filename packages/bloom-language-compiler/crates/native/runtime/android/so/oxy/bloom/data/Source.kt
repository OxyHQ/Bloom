// A server list read a page at a time into a list of ids and its entity (`@oxy.so/bloom-data`'s
// source.ts, the list source `Source.make` uses). Each key has one state per store, and what a read
// does is the TS source's:
// - one request per key at a time: a second caller joins the one in flight;
// - a refresh supersedes what is in flight, and a superseded (or closed store's) answer is dropped;
// - a next page joins an in-flight first page, and never appends to a list refreshed since;
// - failures retry with backoff (1s, 2s, 4s … capped at 30s), three times; the data shown stays;
// - offline, a read waits and resumes on reconnect; retries also wait while the app is behind;
// - fresh data is not read again on observe; stale data (and a disk copy) is shown, then read again;
// - coming to the front and reconnecting read stale, observed keys again;
// - an unobserved key leaves memory after `gcTime` (its disk copy stays).
package so.oxy.bloom.data

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.yield
import so.oxy.bloom.std.TaskSignal
import kotlin.coroutines.resume

/** A key's read state (`SourceState`). */
data class SourceState(
  /** `idle`, `loading` until the first answer, `success`, or `error` after its retries. */
  val status: String = "idle",
  /** `idle`, `fetching` or `paused` (offline). */
  val fetchStatus: String = "idle",
  val error: Throwable? = null,
  val failureCount: Int = 0,
  /** When the data shown was read; 0 before any answer. */
  val updatedAt: Double = 0.0,
  /** Where the data shown came from: `network`, `disk`, or none. */
  val origin: String? = null,
)

/** One page as the server answers it. */
data class Page(val items: List<Any>, val next: String?)

private class SourceQuery(var args: String) {
  var state = SourceState()
  val listeners = LinkedHashSet<() -> Unit>()
  var observers = 0
  var inflight: Inflight? = null
  var epoch = 0
  var gcTimer: (() -> Unit)? = null
  var diskTried = false
  var invalid = false
}

private class Inflight(val promise: Deferred<Unit>, val controller: Controller, val mode: String)

private var nextSourceId = 1

/** A list source: `load(cursor, signal)` reads the page after `cursor` (`null`: the first). */
class ListSource internal constructor(
  val list: EntityList,
  private val load: suspend (String?, TaskSignal) -> Page,
  private val gcTime: Double = 5 * 60_000.0,
) {
  val id = locked { nextSourceId++ }

  private fun queryOf(store: Store, key: String): SourceQuery = locked {
    val name = "$id\u0000$key"
    (store.queries[name] as SourceQuery?) ?: SourceQuery(key).also {
      store.queries[name] = it
      connect(store)
    }
  }

  private fun setState(query: SourceQuery, change: (SourceState) -> SourceState) {
    val next = change(query.state)
    if (next == query.state) return
    query.state = next
    for (listener in query.listeners.toList()) later(listener)
  }

  private fun slotOf(store: Store, key: String): ListSlot = store.listSlot(list.definition, key, true)!!

  private fun isStale(store: Store, query: SourceQuery): Boolean =
    query.invalid || slotOf(store, query.args).state == null || query.state.origin != "network" ||
      dataNow() - query.state.updatedAt >= 0.0

  private fun apply(store: Store, query: SourceQuery, mode: String, page: Page) {
    withStore(store) {
      store.batch {
        val slot = slotOf(store, query.args)
        val ids = page.items.mapNotNull { store.put(list.definition.of, it) }
        val current = if (mode == "next") slot.base else null
        val visited = if (mode == "next" && current?.next != null) current.visited + current.next else emptyList()
        val next = page.next
        val repeats = next != null && next in visited
        val held = HashSet(current?.ids ?: emptyList())
        val unique = ids.filter { held.add(it) }
        store.setList(
          slot,
          ListState(
            ids = if (current != null) current.ids + unique else unique,
            next = if (repeats) null else next,
            hasMore = !repeats && next != null,
            visited = visited,
            updatedAt = dataNow(),
            origin = "network",
          ),
        )
      }
    }
  }

  private fun run(store: Store, query: SourceQuery, mode: String, force: Boolean): Deferred<Unit> {
    val promise = CompletableDeferred<Unit>()
    val controller = Controller()
    val epoch: Int
    var cursor: String? = null
    locked {
      if (store.closed) return CompletableDeferred(Unit)
      query.inflight?.let { inflight ->
        if (mode == "next" || !force) return inflight.promise
        inflight.controller.abort()
        query.inflight = null
      }
      if (mode == "next") {
        val current = slotOf(store, query.args).state
        val next = current?.next
        if (current == null || !current.hasMore || next == null || next in current.visited) return CompletableDeferred(Unit)
        cursor = next
      }
      query.epoch += 1
      epoch = query.epoch
      query.inflight = Inflight(promise, controller, mode)
      setState(query) {
        it.copy(
          status = if (it.status == "idle") "loading" else it.status,
          fetchStatus = if (DataEnvironment.online) "fetching" else "paused",
          failureCount = 0,
        )
      }
    }
    val live = { !controller.aborted && query.epoch == epoch && !store.closed }
    later {
      controller.attach(
        DataRuntime.scope.launch(start = CoroutineStart.UNDISPATCHED) {
          try {
            read(store, query, mode, cursor, controller, live)
          } catch (error: Throwable) {
            if (error !is CancellationException && !controller.aborted) reportError(error)
          } finally {
            locked {
              if (query.inflight?.controller === controller) {
                query.inflight = null
                if (query.state.fetchStatus != "idle" && query.epoch == epoch) setState(query) { it.copy(fetchStatus = "idle") }
                if (query.observers == 0) scheduleGc(store, query)
              }
            }
            promise.complete(Unit)
          }
        },
      )
    }
    return promise
  }

  private suspend fun read(store: Store, query: SourceQuery, mode: String, cursor: String?, controller: Controller, live: () -> Boolean) {
    var failureCount = 0
    while (true) {
      if (!DataEnvironment.online) {
        locked { setState(query) { it.copy(fetchStatus = "paused") } }
        waitFor { DataEnvironment.online }
        if (!live()) return
        locked { setState(query) { it.copy(fetchStatus = "fetching") } }
      }
      val page =
        try {
          val page = withStoreAcross(store) { load(cursor, controller.signal) }
          yield()
          page
        } catch (error: Throwable) {
          if (error is CancellationException || !live()) return
          failureCount += 1
          if (failureCount > 3) {
            locked { setState(query) { it.copy(status = "error", fetchStatus = "idle", error = error, failureCount = failureCount) } }
            return
          }
          locked { setState(query) { it.copy(failureCount = failureCount) } }
          dataSleep(minOf(1000.0 * Math.pow(2.0, (failureCount - 1).toDouble()), 30_000.0))
          if (!(DataEnvironment.online && DataEnvironment.focused)) {
            locked { setState(query) { it.copy(fetchStatus = "paused") } }
            waitFor { DataEnvironment.online && DataEnvironment.focused }
            locked { setState(query) { it.copy(fetchStatus = "fetching") } }
          }
          if (!live()) return
          continue
        }
      locked {
        if (!live()) return
        apply(store, query, mode, page)
        query.invalid = false
        setState(query) {
          it.copy(status = "success", fetchStatus = "idle", error = null, failureCount = 0, updatedAt = dataNow(), origin = "network")
        }
      }
      return
    }
  }

  private suspend fun waitFor(ready: () -> Boolean) {
    if (ready()) return
    suspendCancellableCoroutine { continuation ->
      var stop: () -> Unit = {}
      stop =
        DataEnvironment.subscribe {
          if (ready() && continuation.isActive) {
            stop()
            continuation.resume(Unit)
          }
        }
      // A change between the first check and the subscription is not told again.
      if (ready() && continuation.isActive) {
        stop()
        continuation.resume(Unit)
      }
      continuation.invokeOnCancellation { stop() }
    }
  }

  private fun scheduleGc(store: Store, query: SourceQuery) {
    if (query.gcTimer != null || !gcTime.isFinite() || store.closed) return
    query.gcTimer =
      DataRuntime.clock.schedule(gcTime) {
        locked {
          query.gcTimer = null
          if (query.observers > 0 || query.inflight != null || store.closed) return@locked
          store.queries.remove("$id\u0000${query.args}")
          store.evictList(list.definition, query.args)
          store.collect()
        }
      }
  }

  /** Reads the disk copy while the network read runs, and shows it if it lands first. */
  private fun hydrate(store: Store, query: SourceQuery) {
    if (query.diskTried || store.persister == null || slotOf(store, query.args).state != null) return
    query.diskTried = true
    val read = store.hydrateList(list.definition, query.args)
    read.invokeOnCompletion {
      val found = runCatching { read.getCompleted() }.getOrDefault(false)
      locked {
        if (!found || query.state.origin == "network" || store.closed) return@locked
        val updatedAt = slotOf(store, query.args).state?.updatedAt ?: 0.0
        setState(query) { it.copy(status = "success", origin = "disk", updatedAt = updatedAt) }
      }
    }
  }

  private fun queriesIn(store: Store): List<SourceQuery> =
    store.queries.filterKeys { it.startsWith("$id\u0000") }.values.map { it as SourceQuery }

  private fun connect(store: Store) {
    if (!store.sources.add(id)) return
    val stop =
      DataEnvironment.subscribe { event ->
        if (event != EnvironmentEvent.focus && event != EnvironmentEvent.online) return@subscribe
        val due = locked { queriesIn(store).filter { it.observers > 0 && isStale(store, it) } }
        for (query in due) run(store, query, "first", false)
      }
    store.cleanups.add {
      stop()
      for (query in queriesIn(store)) {
        query.inflight?.controller?.abort()
        query.gcTimer?.invoke()
      }
    }
  }

  private fun fetchIn(store: Store, key: String): Deferred<Unit> = locked {
    val query = queryOf(store, key)
    hydrate(store, query)
    if (!isStale(store, query)) return query.inflight?.promise ?: CompletableDeferred(Unit)
    val promise = run(store, query, "first", false)
    if (query.observers == 0 && query.inflight == null) scheduleGc(store, query)
    promise
  }

  /** Reads the key unless it holds fresh data; joins a read in flight. Never throws. */
  fun fetch(key: String): Deferred<Unit> = fetchIn(currentStore(), key)

  /** Reads the key again, superseding a read in flight. Never throws. */
  fun refresh(key: String): Deferred<Unit> {
    val store = currentStore()
    return run(store, queryOf(store, key), "first", true)
  }

  /** Reads the next page, if there is one; joins a read in flight. Never throws. */
  fun more(key: String): Deferred<Unit> {
    val store = currentStore()
    return run(store, queryOf(store, key), "next", false)
  }

  fun state(key: String): SourceState = locked { queryOf(currentStore(), key).state }

  fun listenState(store: Store, key: String, listener: () -> Unit): () -> Unit = locked {
    val query = queryOf(store, key)
    query.listeners.add(listener)
    return { locked { query.listeners.remove(listener) } }
  }

  /** A reader of the key (a view): holds it and reads it when due, until the returned stop. */
  fun observe(store: Store, key: String): () -> Unit = locked {
    val query = queryOf(store, key)
    query.observers += 1
    query.gcTimer?.invoke()
    query.gcTimer = null
    val slot = slotOf(store, key)
    slot.observed += 1
    fetchIn(store, key)
    return {
      locked {
        query.observers -= 1
        slot.observed -= 1
        if (query.observers == 0 && query.inflight == null) scheduleGc(store, query)
      }
    }
  }
}

fun source(list: EntityList, load: suspend (String?, TaskSignal) -> Page): ListSource = ListSource(list, load)
