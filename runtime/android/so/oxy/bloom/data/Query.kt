// Bloom's keyed queries on Kotlin: `@oxy.so/bloom-data`'s query.ts, the runtime of `@Query(key:)`,
// `@PagedQuery`, `Mutation` and `QueryCache` (stdlib/Bloom/Data.bloom). The spec's section 12
// ("keyed queries") states what every backend keeps, and this file keeps it as query.ts does:
//
// - equal keys share one value and one fetch: a second reader joins the fetch in flight;
// - a value is fresh for `staleTime` after it was read (default 0); a fresh value is not read
//   again when a view appears, a stale one is shown and read again;
// - a failure retries with exponential backoff (1s, 2s, 4s … capped at 30s), three times by
//   default, and the value already held stays;
// - the fetch is cancelled (its coroutine, and its `TaskSignal`) when the key's last reader leaves,
//   when the key is cancelled, and when a refetch supersedes it; a cancelled fetch changes nothing;
// - coming to the front reads stale, observed keys again;
// - an unobserved key leaves memory after `gcTime` (default 5 minutes);
// - an answer equal to the value held keeps the value held (structural sharing).
//
// Keys are lists of strings, numbers, Booleans and maps (`[JSONValue]`), hashed as TanStack Query
// hashes them, so a key reads the same on every backend. The TS cache's bridge to an app's
// react-query client (`install`) has no counterpart here: there is no React on Kotlin.
//
// tests/data/*.scenario hold the cache to the TS one: both run each scenario and must print
// its .out (scripts/data-conformance.sh, test/data-conformance.test.ts).
package so.oxy.bloom.data

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.yield
import so.oxy.bloom.std.TaskSignal

typealias QueryKey = List<Any?>

/** What a keyed fetch is given (its cancellation) and gives back. */
typealias QueryFetch = suspend (TaskSignal) -> Any?

/** A key's state as its readers see it; a new value on every change. */
data class QueryEntryState(
  val data: Any? = null,
  val hasData: Boolean = false,
  /** When the value was read or set (ms since 1970); 0 before. */
  val updatedAt: Double = 0.0,
  val error: Throwable? = null,
  val fetching: Boolean = false,
  /** A read is due but waits for the network (`pausesOffline`, the device offline). */
  val paused: Boolean = false,
  /** Marked stale by `invalidate`, whatever its age. */
  val invalidated: Boolean = false,
)

private val EMPTY = QueryEntryState()

private const val DEFAULT_GC = 5 * 60_000.0
private const val DEFAULT_RETRY = 3.0

/** TanStack Query's key hash: JSON, with every map's keys sorted. */
fun hashKey(key: QueryKey): String = StringBuilder().also { appendHash(it, key) }.toString()

private fun appendHash(out: StringBuilder, value: Any?) {
  when (value) {
    null, Unit -> out.append("null")
    is String -> appendJsonString(out, value)
    is Boolean -> out.append(value)
    is Long, is Int, is Short, is Byte -> out.append(value)
    is Number -> out.append(jsNumber(value.toDouble()))
    is List<*> -> {
      out.append('[')
      value.forEachIndexed { i, item ->
        if (i > 0) out.append(',')
        appendHash(out, item)
      }
      out.append(']')
    }
    is Map<*, *> -> {
      out.append('{')
      var first = true
      for (k in value.keys.map { it.toString() }.sorted()) {
        val item = value[k]
        if (!first) out.append(',')
        first = false
        appendJsonString(out, k)
        out.append(':')
        appendHash(out, item)
      }
      out.append('}')
    }
    else -> appendJsonString(out, value.toString())
  }
}

/** A number as JavaScript writes it (`String(n)`) for the values a key holds. */
internal fun jsNumber(d: Double): String =
  when {
    d.isNaN() || d.isInfinite() -> "null"
    d == Math.floor(d) && Math.abs(d) < 1e21 -> d.toLong().toString()
    else -> d.toString()
  }

private fun appendJsonString(out: StringBuilder, s: String) {
  out.append('"')
  for (c in s) {
    when (c) {
      '"' -> out.append("\\\"")
      '\\' -> out.append("\\\\")
      '\n' -> out.append("\\n")
      '\r' -> out.append("\\r")
      '\t' -> out.append("\\t")
      '\b' -> out.append("\\b")
      '\u000C' -> out.append("\\f")
      else -> if (c < ' ') out.append(String.format("\\u%04x", c.code)) else out.append(c)
    }
  }
  out.append('"')
}

/** Whether `key` starts with every element of `prefix` (TanStack's partial match). */
fun keyStartsWith(key: QueryKey, prefix: QueryKey): Boolean {
  if (prefix.size > key.size) return false
  for (i in prefix.indices) {
    if (hashKey(listOf(key[i])) != hashKey(listOf(prefix[i]))) return false
  }
  return true
}

/**
 * `next` where it differs from `previous`, else `previous`'s own parts (structural sharing): an
 * equal value is the one held, so a reader comparing by identity sees no change.
 */
@Suppress("UNCHECKED_CAST")
fun <T> replaceEqualDeep(previous: Any?, next: T): T {
  if (previous === next) return next
  if (previous == next) return previous as T
  if (previous is List<*> && next is List<*>) {
    val out = ArrayList<Any?>(next.size)
    for (i in next.indices) out.add(if (i < previous.size) replaceEqualDeep(previous[i], next[i]) else next[i])
    return out as T
  }
  if (previous is Map<*, *> && next is Map<*, *>) {
    val out = LinkedHashMap<Any?, Any?>()
    for ((k, v) in next) out[k] = if (previous.containsKey(k)) replaceEqualDeep(previous[k], v) else v
    return out as T
  }
  return next
}

/**
 * A reader holding a key (`observe`): the fetch it reads that key with, bound to that key, and
 * whether it reads at all (`enabled`). `observe`'s stop drops it.
 */
class QueryReader(var fetch: QueryFetch, var enabled: Boolean)

/** A fetch's cancellation: its signal (what Bloom's fetch reads) and its coroutine. */
internal class Controller {
  val signal = TaskSignal()
  @Volatile private var job: Job? = null

  val aborted: Boolean get() = signal.aborted

  fun abort() {
    markAborted(signal)
    job?.cancel(CancellationException("The operation was aborted."))
  }

  /** The coroutine that runs the request: cancelled now if the request was aborted before it started. */
  fun attach(job: Job) {
    this.job = job
    if (aborted) job.cancel(CancellationException("The operation was aborted."))
  }
}

/**
 * Starts `work` once this thread holds the lock no more (`later`), undispatched: the request begins
 * with the call that asks for it, with no lock held, and is cancelled with `controller`.
 */
private fun launchRequest(controller: Controller, work: suspend () -> Unit) {
  later {
    controller.attach(
      DataRuntime.scope.launch(start = CoroutineStart.UNDISPATCHED) {
        if (controller.aborted) throw CancellationException("The operation was aborted.")
        work()
      },
    )
  }
}

/** A request beside the key's read (a next page), aborted with it (`runBeside`). */
internal class Beside(val controller: Controller, val flight: Deferred<Any?>)

class QueryEntry internal constructor(val key: QueryKey, val hash: String) {
  var state: QueryEntryState = EMPTY
    internal set
  internal val listeners = LinkedHashSet<() -> Unit>()
  internal var observers = 0
  internal val readers = LinkedHashSet<QueryReader>()
  internal var controller: Controller? = null
  internal var inFlight: Deferred<Any?>? = null
  internal var beside: Beside? = null
  /** The fetch and options the latest read was given: what an unobserved key is read again with. */
  internal var fetch: QueryFetch? = null
  /** The key's own options, `null` until a read gives them (the cache's `defaults` then). */
  internal var retry: Double? = null
  internal var gcTime: Double? = null
  internal var gcTimer: (() -> Unit)? = null
}

/**
 * The options a key's readers take when they give none (react-query's `defaultOptions.queries`): `QueryCache.configure`.
 * `retryIf` decides each retry by the failures so far and the error, in place of `retry`.
 */
data class QueryDefaults(
  val staleTime: Double? = null,
  val gcTime: Double? = null,
  val retry: Double? = null,
  val retryIf: ((Long, Throwable) -> Boolean)? = null,
  val refetchOnFocus: Boolean? = null,
  /** While the device is offline a read waits instead of failing, its state `paused` (react-query's `networkMode: 'online'`). */
  val pausesOffline: Boolean? = null,
)

/** Which keys a call reaches: those starting with `key`, exactly `key`, or a predicate's. */
data class KeyFilter(
  val key: QueryKey? = null,
  val exact: Boolean = false,
  val where: ((QueryKey) -> Boolean)? = null,
)

/** A key's value before an optimistic change: what a failed mutation restores. */
internal class Snapshot(val key: QueryKey, val state: QueryEntryState)

/** The keys an optimistic change wrote, and their values before it. */
class OptimisticRecord {
  internal val snapshots = LinkedHashMap<String, Snapshot>()
}

private class PendingToken(val args: Any?)

class QueryCache {
  private val entries = LinkedHashMap<String, QueryEntry>()
  /** The optimistic change being recorded, on the thread that runs it. */
  private val recordings = ThreadLocal<OptimisticRecord?>()
  private val pendingMutations = LinkedHashMap<String, LinkedHashSet<PendingToken>>()
  private val mutationListeners = LinkedHashSet<() -> Unit>()
  private var focusStop: (() -> Unit)? = null

  /** Readers that refetch on focus (each knows its own `staleTime`). */
  internal val focusListeners = LinkedHashSet<() -> Unit>()

  /** What a reader that gives no `staleTime`, `gcTime`, `retry` or `refetchOnFocus` takes. */
  @Volatile var defaults: QueryDefaults = QueryDefaults()
    private set

  /** Sets the app's defaults for every key's readers; a key's own options still win. */
  fun configure(defaults: QueryDefaults) = locked {
    val held = this.defaults
    this.defaults =
      QueryDefaults(
        staleTime = defaults.staleTime ?: held.staleTime,
        gcTime = defaults.gcTime ?: held.gcTime,
        // A rule replaces the other kind: the last one set decides.
        retry = if (defaults.retryIf != null) null else defaults.retry ?: held.retry,
        retryIf = if (defaults.retry != null) null else defaults.retryIf ?: held.retryIf,
        refetchOnFocus = defaults.refetchOnFocus ?: held.refetchOnFocus,
        pausesOffline = defaults.pausesOffline ?: held.pausesOffline,
      )
  }

  // ---- reading -------------------------------------------------------------

  /** The key's value, or `null`. */
  fun get(key: QueryKey): Any? = locked {
    val entry = entries[hashKey(key)]
    if (entry != null && entry.state.hasData) entry.state.data else null
  }

  /** The key's entry, made when first read. */
  fun entry(key: QueryKey): QueryEntry = locked {
    val hash = hashKey(key)
    entries[hash] ?: QueryEntry(key, hash).also {
      entries[hash] = it
      scheduleGc(it)
    }
  }

  /** The key's current state (a new value on each change). */
  fun state(key: QueryKey): QueryEntryState = locked { entries[hashKey(key)]?.state ?: EMPTY }

  /** Listens to one key's changes. */
  fun listen(key: QueryKey, listener: () -> Unit): () -> Unit = locked {
    val entry = entry(key)
    entry.listeners.add(listener)
    return { locked { entry.listeners.remove(listener) } }
  }

  /** Tells the key's readers to read again (a state kept beside the cache changed). */
  fun notify(key: QueryKey) = locked {
    val entry = entries[hashKey(key)] ?: return
    tell(entry)
  }

  /** A reader that keeps the key in memory and is told its changes, read with `reader`'s fetch. */
  fun observe(key: QueryKey, listener: () -> Unit, reader: QueryReader): () -> Unit = locked {
    val entry = entry(key)
    entry.observers++
    entry.listeners.add(listener)
    entry.readers.add(reader)
    entry.gcTimer?.invoke()
    entry.gcTimer = null
    connectFocus()
    return {
      locked {
        entry.listeners.remove(listener)
        entry.readers.remove(reader)
        entry.observers--
        if (entry.observers == 0) {
          // The last reader left: its fetch has no one to answer.
          abort(entry)
          scheduleGc(entry)
        }
      }
    }
  }

  /** Whether the key's value is older than `staleTime` (or was invalidated, or is missing). */
  fun isStale(key: QueryKey, staleTime: Double = 0.0): Boolean {
    val state = state(key)
    return !state.hasData || state.invalidated || dataNow() - state.updatedAt >= staleTime
  }

  // ---- fetching ------------------------------------------------------------

  /**
   * Reads the key with `fetch`: joins the fetch in flight, or with `force` supersedes it. Completes
   * with the value, or with the fetch's last error (or the cancellation).
   */
  fun run(
    key: QueryKey,
    fetch: QueryFetch,
    retry: Double? = null,
    gcTime: Double? = null,
    force: Boolean = false,
  ): Deferred<Any?> {
    val flight = CompletableDeferred<Any?>()
    val controller = Controller()
    val entry: QueryEntry
    val again: (Long, Throwable) -> Boolean
    val pauses: Boolean
    locked {
      entry = entry(key)
      entry.fetch = fetch
      if (retry != null) entry.retry = retry
      if (gcTime != null) entry.gcTime = gcTime
      val held = entry.inFlight
      if (held != null && !force) return held
      if (held != null) abort(entry)
      entry.controller = controller
      entry.inFlight = flight
      write(entry, entry.state.copy(fetching = true))
      val own = entry.retry
      val configured = this.defaults
      pauses = configured.pausesOffline == true
      val retryIf = configured.retryIf
      again =
        when {
          own != null -> { failures, _ -> failures < own }
          retryIf != null -> retryIf
          else -> { failures, _ -> failures < (configured.retry ?: DEFAULT_RETRY) }
        }
    }
    // Its answer is handled after a dispatch, as a promise's is.
    launchRequest(controller) {
      val value =
        try {
          val value = attempt(fetch, controller, again) { if (pauses) waitForNetwork(entry, controller) }
          yield()
          value
        } catch (error: Throwable) {
          locked {
            if (entry.controller === controller) {
              settle(entry)
              write(entry, entry.state.copy(fetching = false, paused = false, error = if (controller.aborted) entry.state.error else error))
            }
          }
          flight.completeExceptionally(error)
          return@launchRequest
        }
      val data =
        locked {
          if (entry.controller !== controller) {
            value
          } else {
            settle(entry)
            val data = replaceEqualDeep(entry.state.data, value)
            write(entry, QueryEntryState(data = data, hasData = true, updatedAt = dataNow()))
            data
          }
        }
      flight.complete(data)
    }
    return flight
  }

  private suspend fun attempt(
    fetch: QueryFetch,
    controller: Controller,
    again: (Long, Throwable) -> Boolean,
    beforeEach: suspend () -> Unit = {},
  ): Any? {
    var failures = 0
    while (true) {
      try {
        beforeEach()
        return fetch(controller.signal)
      } catch (error: Throwable) {
        currentCoroutineContext().ensureActive()
        if (controller.aborted || !again(failures.toLong(), error)) throw error
        dataSleep(minOf(1000.0 * Math.pow(2.0, failures.toDouble()), 30_000.0))
      }
      failures++
    }
  }

  /** With `pausesOffline`: waits for the network before a try, the key's state `paused` meanwhile. */
  private suspend fun waitForNetwork(entry: QueryEntry, controller: Controller) {
    if (DataEnvironment.online) return
    locked { if (entry.controller === controller) write(entry, entry.state.copy(paused = true)) }
    try {
      suspendCancellableCoroutine { continuation ->
        val stop =
          DataEnvironment.subscribe {
            if (DataEnvironment.online && continuation.isActive) continuation.resume(Unit)
          }
        continuation.invokeOnCancellation { stop() }
        // A change between the first check and the subscription is not told again.
        if (DataEnvironment.online && continuation.isActive) continuation.resume(Unit)
      }
    } finally {
      locked { if (entry.controller === controller && entry.state.paused) write(entry, entry.state.copy(paused = false)) }
    }
  }

  /**
   * Runs `request` beside the key's read (a paged reader's next page), one per key at a time. It is
   * aborted with the key's read: on `cancel`, when the last reader leaves, when a refetch supersedes
   * it. An aborted request's answer is dropped; else `apply` writes it.
   */
  fun runBeside(key: QueryKey, request: suspend (TaskSignal) -> Any?, apply: (Any?) -> Unit): Deferred<Any?> {
    val controller = Controller()
    val flight = CompletableDeferred<Any?>()
    val entry: QueryEntry
    locked {
      entry = entry(key)
      entry.beside?.let { return it.flight }
      entry.beside = Beside(controller, flight)
      // Its readers learn a request is in flight (`isLoadingMore`).
      tell(entry)
    }
    // Whether this request is still the key's (not aborted); it stops being so.
    fun finish(): Boolean {
      if (entry.beside?.controller !== controller) return false
      entry.beside = null
      return true
    }
    launchRequest(controller) {
      val value =
        try {
          val value = request(controller.signal)
          yield()
          value
        } catch (error: Throwable) {
          locked { if (finish()) tell(entry) }
          flight.completeExceptionally(error)
          return@launchRequest
        }
      locked {
        if (finish()) {
          apply(value)
          tell(entry)
        }
      }
      flight.complete(value)
    }
    return flight
  }

  /** The key's request beside its read in flight (`runBeside`), if any. */
  fun besideFlight(key: QueryKey): Deferred<Any?>? = locked { entries[hashKey(key)]?.beside?.flight }

  /** Reads the key unless its value is fresh, and gives the value (`fetchQuery`). */
  suspend fun fetch(key: QueryKey, fetch: QueryFetch, staleTime: Double? = null, gcTime: Double? = null, retry: Double? = null): Any? {
    if (!isStale(key, staleTime ?: defaults.staleTime ?: 0.0)) return state(key).data
    return run(key, fetch, retry = retry, gcTime = gcTime).await()
  }

  /** `fetch` whose failure is dropped: warms the key for a view about to read it. */
  suspend fun prefetch(key: QueryKey, fetch: QueryFetch, staleTime: Double? = null, gcTime: Double? = null, retry: Double? = null) {
    try {
      fetch(key, fetch, staleTime, gcTime, retry)
    } catch (error: Throwable) {
      currentCoroutineContext().ensureActive()
      // A prefetch is a hint; the view's own read reports the failure.
    }
  }

  /** Reads the matching observed keys again now (with their reader's fetch) and waits for them. */
  suspend fun refetch(filter: KeyFilter) {
    val flights =
      locked {
        matching(filter).mapNotNull { entry -> readerFetch(entry)?.let { run(entry.key, it, force = true) } }
      }
    for (flight in flights) {
      try {
        flight.await()
      } catch (error: Throwable) {
        currentCoroutineContext().ensureActive()
      }
    }
  }

  // ---- writing ---------------------------------------------------------------

  /** Sets the key's value; `null` changes nothing. */
  fun set(key: QueryKey, value: Any?) = update(key) { value }

  /** Changes the key's value with `change(old)`; `null` from it changes nothing. `change` runs with no lock held. */
  fun update(key: QueryKey, change: (Any?) -> Any?) {
    val held = locked { entry(key).state.takeIf { it.hasData }?.data }
    val next = change(held) ?: return
    locked {
      val entry = entry(key)
      val old = if (entry.state.hasData) entry.state.data else null
      remember(entry)
      write(entry, entry.state.copy(data = replaceEqualDeep(old, next), hasData = true, updatedAt = dataNow(), error = null))
    }
  }

  /**
   * Changes the value of every key `where` takes that holds one with `change(old)`; `null` from it
   * leaves that key alone. A paged key's pages are never given to it: `where` picks keys holding
   * values of one type.
   */
  fun updateWhere(where: (QueryKey) -> Boolean, change: (Any?) -> Any?) = locked {
    for (entry in matching(KeyFilter(where = where))) {
      val old = if (entry.state.hasData) entry.state.data else null
      if (old == null || old is PagedValue) continue
      val next = change(old) ?: continue
      remember(entry)
      write(entry, entry.state.copy(data = replaceEqualDeep(old, next), hasData = true, updatedAt = dataNow(), error = null))
    }
  }

  /** Marks the matching keys stale; the observed ones are read again now (`active`), every one (`all`) or none. */
  fun invalidate(filter: KeyFilter, refetch: String = "active") = locked {
    for (entry in matching(filter)) {
      write(entry, entry.state.copy(invalidated = true))
      // `all` reaches the unobserved keys too, not a key whose readers are all disabled.
      val fetch =
        if (refetch == "none") null
        else readerFetch(entry) ?: if (refetch == "all" && entry.observers == 0) entry.fetch else null
      if (fetch != null) run(entry.key, fetch, force = true)
    }
  }

  /** Stops the matching keys' fetches in flight; their values stay as they were. */
  fun cancel(filter: KeyFilter) = locked { for (entry in matching(filter)) abort(entry) }

  /** Forgets the matching keys: a reader reads them again from the start. */
  fun remove(filter: KeyFilter) = locked {
    for (entry in matching(filter)) {
      abort(entry)
      if (entry.observers > 0) {
        write(entry, EMPTY)
        val fetch = readerFetch(entry)
        if (fetch != null) run(entry.key, fetch)
      } else {
        entries.remove(entry.hash)
      }
    }
  }

  /** Forgets every key and mutation (tests; an account switch). */
  fun clear() = locked {
    for (entry in entries.values.toList()) {
      // Forgotten, not changed: no reader is told.
      entry.listeners.clear()
      abort(entry)
      entry.gcTimer?.invoke()
    }
    entries.clear()
    pendingMutations.clear()
  }

  // ---- optimistic changes ---------------------------------------------------

  /** Runs `change` recording the value of every key it sets first, so `rollback` restores them all. */
  fun optimistic(change: () -> Unit): OptimisticRecord {
    val record = OptimisticRecord()
    val outer = recordings.get()
    recordings.set(record)
    try {
      change()
    } finally {
      recordings.set(outer)
    }
    return record
  }

  /** Puts back what an optimistic change replaced. */
  fun rollback(record: OptimisticRecord) = locked {
    for (snapshot in record.snapshots.values) {
      val entry = entry(snapshot.key)
      write(entry, snapshot.state.copy(fetching = entry.state.fetching))
    }
  }

  /** A mutation with key `key` started with `args`: until `done`, `pending` lists them. */
  fun mutationStarted(key: QueryKey, args: Any?): () -> Unit = locked {
    val hash = hashKey(key)
    val token = PendingToken(args)
    val set = pendingMutations.getOrPut(hash) { LinkedHashSet() }
    set.add(token)
    tellMutations()
    return {
      locked {
        set.remove(token)
        if (set.isEmpty() && pendingMutations[hash] === set) pendingMutations.remove(hash)
        tellMutations()
      }
    }
  }

  /** The arguments of the mutations with key `key` in flight (`useMutationState`'s). */
  fun pending(key: QueryKey): List<Any?> = locked {
    pendingMutations[hashKey(key)]?.map { it.args } ?: emptyList()
  }

  fun listenMutations(listener: () -> Unit): () -> Unit = locked {
    mutationListeners.add(listener)
    return { locked { mutationListeners.remove(listener) } }
  }

  // ---- internals ----------------------------------------------------------------

  private fun matching(filter: KeyFilter): List<QueryEntry> {
    val hash = if (filter.key != null && filter.exact) hashKey(filter.key) else null
    return entries.values.filter { entry ->
      val keyed =
        if (hash != null) entry.hash == hash else filter.key == null || keyStartsWith(entry.key, filter.key)
      keyed && (filter.where?.invoke(entry.key) ?: true)
    }
  }

  /** The fetch of the key's latest enabled reader; none while unobserved or only disabled readers hold it. */
  private fun readerFetch(entry: QueryEntry): QueryFetch? {
    var fetch: QueryFetch? = null
    for (reader in entry.readers) if (reader.enabled) fetch = reader.fetch
    return fetch
  }

  private fun remember(entry: QueryEntry) {
    val record = recordings.get() ?: return
    if (!record.snapshots.containsKey(entry.hash)) record.snapshots[entry.hash] = Snapshot(entry.key, entry.state)
  }

  private fun write(entry: QueryEntry, state: QueryEntryState) {
    entry.state = state
    tell(entry)
  }

  /** Tells the key's listeners, once the lock is released. */
  private fun tell(entry: QueryEntry) {
    for (listener in entry.listeners.toList()) later(listener)
  }

  /** Stops the key's read in flight and the request beside it. */
  private fun abort(entry: QueryEntry) {
    val beside = entry.beside
    entry.beside = null
    beside?.controller?.abort()
    val controller = entry.controller
    if (controller != null) {
      settle(entry)
      controller.abort()
    }
    if (controller != null && entry.state.fetching) write(entry, entry.state.copy(fetching = false, paused = false))
    else if (beside != null) tell(entry)
  }

  private fun settle(entry: QueryEntry) {
    entry.controller = null
    entry.inFlight = null
  }

  private fun scheduleGc(entry: QueryEntry) {
    entry.gcTimer?.invoke()
    entry.gcTimer = null
    val gcTime = entry.gcTime ?: defaults.gcTime ?: DEFAULT_GC
    if (!gcTime.isFinite()) return
    entry.gcTimer =
      DataRuntime.clock.schedule(gcTime) {
        locked {
          entry.gcTimer = null
          if (entry.observers == 0 && entries[entry.hash] === entry) entries.remove(entry.hash)
        }
      }
  }

  private fun tellMutations() {
    for (listener in mutationListeners.toList()) later(listener)
  }

  /** Reads stale, observed keys again when the app comes to the front or back online. */
  private fun connectFocus() {
    if (focusStop != null) return
    focusStop =
      DataEnvironment.subscribe { event ->
        if (event != EnvironmentEvent.focus && event != EnvironmentEvent.online) return@subscribe
        for (listener in locked { focusListeners.toList() }) listener()
      }
  }

  /** Whether the key is held in memory (tests: garbage collection). */
  fun holds(key: QueryKey): Boolean = locked { entries.containsKey(hashKey(key)) }
}

/** The app's one cache: `QueryCache.shared` in Bloom. */
val queryCache = QueryCache()

/** `true` for the error a cancelled fetch ends with. */
fun isAbort(error: Throwable?): Boolean = error is CancellationException

private fun markAborted(signal: TaskSignal) {
  signal.aborted = true
}
