// The data of one account on Kotlin (`@oxy.so/bloom-data`'s store.ts, definition.ts, root.ts and
// persist.ts): every `@Model` record and list in memory, who listens to which, the optimistic layers
// of actions in flight, and the write-behind queue to the durable copy. What Data.bloom reaches is
// ported (records keyed by id, lists of ids, layers, batching, the durable copy); bloom-data's refs,
// `combine`, secondary indexes and `onStore` are options `@Model` never sets.
//
// A record is `Any` (a Bloom struct, or JSON-shaped data). The durable copy stores JSON: an entity's
// `encode`/`decode` (JSON-shaped records by default; a struct's come from its `Codable` model's codec,
// and a struct with none is kept in memory only).
package so.oxy.bloom.data

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.asContextElement

// ---- definitions --------------------------------------------------------------------------

/** What `entity()` declares, as the store reads it: one set serves every store. */
class EntityDefinition(
  val type: String,
  val idOf: (Any) -> String?,
  /** The persisted schema version, or `null` when the type is memory only. */
  val persistVersion: Int?,
  /** Whether stored rows age out (a model's never do). */
  val expires: Boolean,
  /** The record as the durable copy stores it, or `null` when it cannot be (not written then). */
  val encode: (Any) -> String? = ::jsonOf,
  val decode: (String) -> Any? = ::parseJson,
)

/** What `list()` declares: ordered ids into an entity, per key. */
class ListDefinition(
  val type: String,
  val of: EntityDefinition,
  /** Whether a key's list is copied to the durable store. */
  val persist: (String) -> Boolean,
)

/** A list's state for one key: ordered ids into its entity, and the source's page data. */
data class ListState(
  val ids: List<String>,
  val extra: Any? = null,
  /** The cursor of the next page, if the server gave one. */
  val next: String? = null,
  val hasMore: Boolean = false,
  /** Every cursor already read, so a server that repeats one cannot loop. */
  val visited: List<String> = emptyList(),
  /** When the server answered (ms since 1970); 0 for a local list. */
  val updatedAt: Double = 0.0,
  /** Where the list came from: `network`, `disk` or `local`. */
  val origin: String = "local",
)

/** A list change: an action's layer, or a local write outside one. */
sealed interface ListOp {
  data class Insert(val ids: List<String>, val at: Int? = null) : ListOp

  data class Remove(val ids: List<String>) : ListOp

  data class Move(val id: String, val to: Int) : ListOp
}

/** `state` with `op` applied, or `state` itself when nothing changes. */
fun applyListOp(state: ListState, op: ListOp): ListState {
  val ids = state.ids
  return when (op) {
    is ListOp.Insert -> {
      val held = HashSet(ids)
      val added = op.ids.filter { held.add(it) }
      if (added.isEmpty()) return state
      val at = (op.at ?: ids.size).coerceIn(0, ids.size)
      state.copy(ids = ids.subList(0, at) + added + ids.subList(at, ids.size))
    }
    is ListOp.Remove -> {
      val removed = op.ids.toSet()
      val kept = ids.filter { it !in removed }
      if (kept.size == ids.size) state else state.copy(ids = kept)
    }
    is ListOp.Move -> {
      val from = ids.indexOf(op.id)
      if (from < 0) return state
      val rest = ids.filter { it != op.id }
      val to = op.to.coerceIn(0, rest.size)
      if (to == from) state else state.copy(ids = rest.subList(0, to) + op.id + rest.subList(to, rest.size))
    }
  }
}

private val entityDefinitions = LinkedHashMap<String, EntityDefinition>()
private val listDefinitions = LinkedHashMap<String, ListDefinition>()

/** Records a definition by type (a module evaluated again replaces its own). */
fun registerDefinition(definition: EntityDefinition) = locked { entityDefinitions[definition.type] = definition }

fun registerDefinition(definition: ListDefinition) = locked { listDefinitions[definition.type] = definition }

private fun persisted() = locked { entityDefinitions.values.filter { it.persistVersion != null } }

// ---- the durable copy -------------------------------------------------------------------------

/** What the durable copy is opened with (`persist.ts`'s `OpenOptions`). */
data class OpenOptions(
  /** Each persisted type's schema version: rows of another version are deleted. */
  val versions: Map<String, Int>,
  val maxAgeMs: Double,
  /** Types whose rows never age out. */
  val keep: List<String>,
)

data class StoredRecord(val id: String, val json: String)

/** A list's stored ids and page data (JSON, without its ids), with the stored records it names. */
data class StoredList(val ids: List<String>, val json: String, val records: List<StoredRecord>)

data class RecordWrite(val type: String, val id: String, val json: String?)

data class ListWrite(val type: String, val key: String, val ids: List<String>?, val json: String?)

/** One transaction: records and lists to upsert, or (`json == null`) delete. */
data class PersistBatch(val records: List<RecordWrite>, val lists: List<ListWrite>)

/** The durable copy, as the store sees it: written in the background, read when a screen opens. */
interface Persister {
  suspend fun open(options: OpenOptions)

  suspend fun readRecords(type: String, ids: List<String>): List<StoredRecord>

  suspend fun readList(type: String, key: String, recordType: String): StoredList?

  suspend fun write(batch: PersistBatch)

  suspend fun close()

  suspend fun destroy()
}

// ---- memory -----------------------------------------------------------------------------------

/** One record in memory: the server's `base`, the layers of actions in flight, and their `value`. */
class Slot internal constructor(val definition: EntityDefinition, val id: String) {
  internal var base: Any? = null
  internal var layers: MutableList<Pair<Int, Any>>? = null
  var value: Any? = null
    internal set
  internal var changedAt = 0L
  internal var listeners: LinkedHashSet<() -> Unit>? = null
  internal var touchedAt = 0.0
}

/** One list in memory, like a record's slot. */
class ListSlot internal constructor(val definition: ListDefinition, val key: String) {
  internal var base: ListState? = null
  internal var layers: MutableList<Pair<Int, MutableList<ListOp>>>? = null
  var state: ListState? = null
    internal set
  internal var changedAt = 0L
  internal var listeners: LinkedHashSet<() -> Unit>? = null
  /** Set while a source observes the list, so garbage collection keeps it. */
  internal var observed = 0
}

/** An action call's optimistic layer: the records and lists it changed. */
class Layer internal constructor(val id: Int) {
  internal val slots = LinkedHashSet<Slot>()
  internal val lists = LinkedHashSet<ListSlot>()
}

private var nextLayerId = 1

private const val DAY_MS = 24 * 60 * 60 * 1000.0

/**
 * The data of one account: a store is closed when its account is left, and a closed store ignores
 * every write, so an answer that lands after an account switch is dropped.
 */
class Store(val persister: Persister? = null, private val persistMaxAgeMs: Double = 7 * DAY_MS) {
  /** Logical time: every change to a record or list moves it. */
  var clock = 0L
    private set

  @Volatile var closed = false
    private set

  /** Source state by source and key; owned by Source.kt. */
  internal val queries = LinkedHashMap<String, Any>()
  internal val sources = HashSet<Int>()
  /** Things to undo when the store closes (environment listeners, timers). */
  internal val cleanups = LinkedHashSet<() -> Unit>()

  private val tables = LinkedHashMap<String, LinkedHashMap<String, Slot>>()
  private val lists = LinkedHashMap<String, LinkedHashMap<String, ListSlot>>()
  private val listDefinitionsHeld = LinkedHashMap<String, ListDefinition>()
  private var batchDepth = 0
  private val pending = LinkedHashSet<() -> Unit>()
  /** The layer an action's `optimistic` is writing, on the thread that runs it. */
  private val layerScopes = ThreadLocal<Layer?>()
  private var layerScope: Layer?
    get() = layerScopes.get()
    set(value) = layerScopes.set(value)
  private val dirtyRecords = LinkedHashSet<Slot>()
  private val dirtyLists = LinkedHashSet<ListSlot>()
  private var cancelFlush: (() -> Unit)? = null
  private var flushing: Deferred<Unit> = CompletableDeferred(Unit)
  @Volatile private var persisterFailed = false
  private var opened: Deferred<Unit>? = null
  private val listReads = HashMap<String, Deferred<Boolean>>()
  private var closing: Deferred<Unit>? = null

  /** Opens the durable copy, once; every read and write waits for it. */
  fun ready(): Deferred<Unit> = locked {
    val persister = persister ?: return CompletableDeferred(Unit)
    opened ?: DataRuntime.scope.async {
      try {
        val persisted = persisted()
        persister.open(
          OpenOptions(
            versions = persisted.associate { it.type to (it.persistVersion ?: 0) },
            maxAgeMs = persistMaxAgeMs,
            keep = persisted.filter { !it.expires }.map { it.type },
          ),
        )
      } catch (error: Throwable) {
        currentCoroutineContext().ensureActive()
        persisterFailed = true
        reportError(error)
      }
    }.also { opened = it }
  }

  // ── tables ──────────────────────────────────────────────────

  private fun register(definition: EntityDefinition): LinkedHashMap<String, Slot> =
    tables.getOrPut(definition.type) { LinkedHashMap() }

  /** The record's slot; `create` makes an empty one (to listen for its arrival). */
  fun slot(definition: EntityDefinition, id: String, create: Boolean = false): Slot? = locked {
    val table = register(definition)
    table[id] ?: if (create) Slot(definition, id).also { table[id] = it } else null
  }

  /** Every id of `definition` held in memory. */
  fun ids(definition: EntityDefinition): List<String> = locked {
    register(definition).filter { it.value.value != null }.keys.toList()
  }

  fun listSlot(definition: ListDefinition, key: String, create: Boolean = false): ListSlot? = locked {
    val held =
      lists.getOrPut(definition.type) {
        listDefinitionsHeld[definition.type] = definition
        register(definition.of)
        LinkedHashMap()
      }
    held[key] ?: if (create) ListSlot(definition, key).also { held[key] = it } else null
  }

  // ── notification ────────────────────────────────────────────

  /**
   * Runs `fn` with every listener told once, after it returns. `fn` is the caller's code (a realtime
   * handler, an optimistic change): it runs with no lock held, and each write it makes takes it.
   */
  fun <T> batch(fn: () -> T): T {
    locked { batchDepth += 1 }
    try {
      return fn()
    } finally {
      locked {
        batchDepth -= 1
        if (batchDepth == 0) flushListeners()
      }
    }
  }

  private fun queue(listeners: Set<() -> Unit>?) {
    if (listeners == null) return
    pending.addAll(listeners)
    if (batchDepth == 0) flushListeners()
  }

  private fun flushListeners() {
    val each = pending.toList()
    pending.clear()
    for (listener in each) later(listener)
  }

  /** Listens to a record's or a list's changes. */
  fun listen(slot: Slot, listener: () -> Unit): () -> Unit = locked {
    (slot.listeners ?: LinkedHashSet<() -> Unit>().also { slot.listeners = it }).add(listener)
    return {
      locked {
        slot.listeners?.remove(listener)
        if (slot.listeners?.isEmpty() == true) slot.listeners = null
      }
    }
  }

  fun listen(slot: ListSlot, listener: () -> Unit): () -> Unit = locked {
    (slot.listeners ?: LinkedHashSet<() -> Unit>().also { slot.listeners = it }).add(listener)
    return {
      locked {
        slot.listeners?.remove(listener)
        if (slot.listeners?.isEmpty() == true) slot.listeners = null
      }
    }
  }

  // ── record writes ───────────────────────────────────────────

  /** Stores a record as the server sent it; its id, or `null` when it has none. */
  fun put(definition: EntityDefinition, record: Any): String? = locked {
    if (closed) return null
    val id = definition.idOf(record)?.takeIf { it.isNotEmpty() } ?: return null
    writeBase(slot(definition, id, true)!!, record)
    id
  }

  /** Merges `partial` into the record; inside an action's `optimistic`, as that action's layer. */
  fun merge(definition: EntityDefinition, id: String, partial: Any): Boolean = locked {
    if (closed) return false
    val slot = slot(definition, id)
    if (slot?.value == null) return false
    val scope = layerScope
    if (scope != null) {
      val layers = slot.layers ?: mutableListOf<Pair<Int, Any>>().also { slot.layers = it }
      val at = layers.indexOfFirst { it.first == scope.id }
      if (at >= 0) layers[at] = scope.id to merge(layers[at].second, partial)
      else layers.add(scope.id to partial)
      scope.slots.add(slot)
      recompute(slot)
      return true
    }
    val base = slot.base ?: return false
    writeBase(slot, merge(base, partial))
    true
  }

  /** Replaces the record by `next` (`null`: removes it). */
  fun replace(definition: EntityDefinition, id: String, next: Any?): Boolean = locked {
    if (closed) return false
    if (next == null) return remove(definition, id)
    val slot = slot(definition, id)
    if (slot?.value == null) return false
    if (layerScope != null) return merge(definition, id, next)
    writeBase(slot, next)
    true
  }

  /** Forgets the record, in memory and on disk, and drops it from every list of its entity. */
  fun remove(definition: EntityDefinition, id: String): Boolean = locked {
    if (closed) return false
    val slot = slot(definition, id)
    if (slot?.value == null) return false
    batch {
      slot.layers = null
      writeBase(slot, null)
      for ((type, held) in lists) {
        val listDefinition = listDefinitionsHeld[type]
        if (listDefinition?.of !== definition) continue
        for (list in held.values) {
          list.base?.let { setList(list, applyListOp(it, ListOp.Remove(listOf(id)))) }
        }
      }
    }
    true
  }

  private fun writeBase(slot: Slot, base: Any?) {
    slot.base = if (base == null) null else share(slot.base, base)
    slot.touchedAt = dataNow()
    if (slot.definition.persistVersion != null && persister != null) {
      dirtyRecords.add(slot)
      scheduleFlush()
    }
    recompute(slot)
  }

  private fun recompute(slot: Slot) {
    var value = slot.base
    val layers = slot.layers
    if (value != null && layers != null) for ((_, partial) in layers) value = merge(value, partial)
    value = share(slot.value, value)
    if (value === slot.value) return
    slot.value = value
    clock += 1
    slot.changedAt = clock
    queue(slot.listeners)
  }

  // ── optimistic layers ───────────────────────────────────────

  /** Runs `fn` with this thread's record and list writes captured as one new layer. */
  fun layer(fn: () -> Unit): Layer {
    val scope = locked { Layer(nextLayerId++) }
    val outer = layerScope
    layerScope = scope
    try {
      batch(fn)
    } finally {
      layerScope = outer
    }
    return scope
  }

  /** Writes a layer into the server copy of every record and list it touched, then removes it. */
  fun commitLayer(layer: Layer): Unit = locked {
    if (closed) return
    batch {
      for (slot in layer.slots) {
        val entry = slot.layers?.firstOrNull { it.first == layer.id } ?: continue
        unlayer(slot, layer.id)
        val base = slot.base
        if (base != null) writeBase(slot, merge(base, entry.second)) else recompute(slot)
      }
      for (slot in layer.lists) {
        val entry = slot.layers?.firstOrNull { it.first == layer.id } ?: continue
        unlistLayer(slot, layer.id)
        var base = slot.base
        for (op in entry.second) base = base?.let { applyListOp(it, op) }
        if (base !== slot.base) setList(slot, base) else recomputeList(slot)
      }
    }
  }

  /** Removes a layer from every record and list it touched (an action's rollback). */
  fun dropLayer(layer: Layer): Unit = locked {
    if (closed) return
    batch {
      for (slot in layer.slots) {
        unlayer(slot, layer.id)
        recompute(slot)
      }
      for (slot in layer.lists) {
        unlistLayer(slot, layer.id)
        recomputeList(slot)
      }
    }
  }

  private fun unlayer(slot: Slot, id: Int) {
    val layers = slot.layers ?: return
    layers.removeAll { it.first == id }
    if (layers.isEmpty()) slot.layers = null
  }

  private fun unlistLayer(slot: ListSlot, id: Int) {
    val layers = slot.layers ?: return
    layers.removeAll { it.first == id }
    if (layers.isEmpty()) slot.layers = null
  }

  // ── reads ───────────────────────────────────────────────────

  /** The record as readers see it (its layers over it). */
  fun read(definition: EntityDefinition, id: String): Any? = locked { slot(definition, id)?.value }

  // ── lists ───────────────────────────────────────────────────

  /** Writes a list's own state (a source's page, a local write); any layer stays over it. */
  fun setList(slot: ListSlot, base: ListState?): Unit = locked {
    if (closed || slot.base === base) return
    slot.base = base
    if (persister != null && slot.definition.persist(slot.key)) {
      dirtyLists.add(slot)
      scheduleFlush()
    }
    recomputeList(slot)
  }

  /** Inserts, removes or moves ids: inside an action's `optimistic` as its layer, else on a held list. */
  fun changeList(definition: ListDefinition, key: String, op: ListOp): Unit = locked {
    if (closed) return
    val slot = listSlot(definition, key, true)!!
    val scope = layerScope
    if (scope != null) {
      val layers = slot.layers ?: mutableListOf<Pair<Int, MutableList<ListOp>>>().also { slot.layers = it }
      val entry = layers.firstOrNull { it.first == scope.id }
      if (entry != null) entry.second.add(op) else layers.add(scope.id to mutableListOf(op))
      scope.lists.add(slot)
      recomputeList(slot)
      return
    }
    slot.base?.let { setList(slot, applyListOp(it, op)) }
  }

  private fun recomputeList(slot: ListSlot) {
    var state = slot.base
    for ((_, ops) in slot.layers ?: emptyList()) for (op in ops) state = state?.let { applyListOp(it, op) }
    if (state === slot.state) return
    slot.state = state
    clock += 1
    slot.changedAt = clock
    queue(slot.listeners)
  }

  // ── the durable copy ────────────────────────────────────────

  private fun scheduleFlush() {
    if (cancelFlush != null || closed) return
    cancelFlush =
      afterFrame {
        locked { cancelFlush = null }
        flush()
      }
  }

  /** Writes every change queued since the last flush, in one transaction. */
  fun flush(): Deferred<Unit> = locked {
    cancelFlush?.invoke()
    cancelFlush = null
    val persister = persister
    if (persister == null || (dirtyRecords.isEmpty() && dirtyLists.isEmpty())) return flushing
    val records = ArrayList<RecordWrite>()
    for (slot in dirtyRecords) {
      val base = slot.base
      if (base == null) {
        records.add(RecordWrite(slot.definition.type, slot.id, null))
        continue
      }
      val json = slot.definition.encode(base) ?: continue
      records.add(RecordWrite(slot.definition.type, slot.id, json))
    }
    val listWrites =
      dirtyLists.map { slot ->
        // The list's own state: a layer is never written.
        val state = slot.base
        ListWrite(slot.definition.type, slot.key, state?.ids, state?.let { listJson(it) })
      }
    dirtyRecords.clear()
    dirtyLists.clear()
    val previous = flushing
    val batch = PersistBatch(records, listWrites)
    flushing =
      DataRuntime.scope.async {
        try {
          previous.await()
          ready().await()
          if (!persisterFailed) persister.write(batch)
        } catch (error: Throwable) {
          currentCoroutineContext().ensureActive()
          reportError(error)
        }
      }
    flushing
  }

  /** Reads records from the durable copy into memory, never over a held one. */
  suspend fun hydrate(definition: EntityDefinition, ids: List<String>) {
    val persister = persister ?: return
    if (definition.persistVersion == null) return
    val missing = ids.filter { slot(definition, it)?.base == null }
    if (missing.isEmpty()) return
    ready().await()
    if (persisterFailed || closed) return
    val stored = persister.readRecords(definition.type, missing)
    if (closed) return
    putStored(definition, stored)
  }

  private fun putStored(definition: EntityDefinition, stored: List<StoredRecord>) {
    batch {
      for ((id, json) in stored) {
        val slot = slot(definition, id, true)!!
        if (slot.base != null) continue
        val base = runCatching { definition.decode(json) }.getOrNull() ?: continue
        slot.base = base
        slot.touchedAt = dataNow()
        recompute(slot)
      }
    }
  }

  /** Sets a list read from disk, keeping only the ids whose records are held. */
  private fun setStoredList(definition: ListDefinition, key: String, stored: StoredList): Boolean = locked {
    val slot = listSlot(definition, key, true)!!
    if (slot.base != null || closed) return false
    val rest = runCatching { parseJson(stored.json) as Map<*, *> }.getOrNull() ?: return false
    val ids = stored.ids.filter { slot(definition.of, it)?.value != null }
    // Read from disk, so not written back.
    slot.base =
      ListState(
        ids = ids,
        extra = rest["extra"],
        next = rest["next"] as String?,
        hasMore = rest["hasMore"] as Boolean? ?: false,
        visited = (rest["visited"] as List<*>?)?.map { it.toString() } ?: emptyList(),
        updatedAt = (rest["updatedAt"] as Number?)?.toDouble() ?: 0.0,
        origin = "disk",
      )
    recomputeList(slot)
    true
  }

  /**
   * Reads a list and its records from the durable copy, unless memory holds the list. Concurrent
   * reads of one list share one read. Completes with whether it was read.
   */
  fun hydrateList(definition: ListDefinition, key: String): Deferred<Boolean> = locked {
    val id = "${definition.type}\u0000$key"
    listReads[id] ?: DataRuntime.scope.async {
      try {
        readList(definition, key)
      } finally {
        locked { listReads.remove(id) }
      }
    }.also { if (!it.isCompleted) listReads[id] = it }
  }

  private suspend fun readList(definition: ListDefinition, key: String): Boolean {
    val persister = persister ?: return false
    if (!definition.persist(key)) return false
    if (listSlot(definition, key)?.base != null) return false
    ready().await()
    if (persisterFailed || closed) return false
    val stored = persister.readList(definition.type, key, definition.of.type) ?: return false
    if (closed) return false
    if (definition.of.persistVersion != null) putStored(definition.of, stored.records)
    return setStoredList(definition, key, stored)
  }

  // ── memory ──────────────────────────────────────────────────

  /** Drops from memory (never from disk) every record nothing holds and not written for `idleMs`. */
  fun collect(idleMs: Double = 60_000.0): Unit = locked {
    val now = dataNow()
    val keep = HashSet<Slot>()
    for ((type, held) in lists) {
      val definition = listDefinitionsHeld[type] ?: continue
      for (list in held.values) for (id in list.state?.ids ?: emptyList()) slot(definition.of, id)?.let { keep.add(it) }
    }
    for (table in tables.values) {
      for (slot in table.values) if (slot.listeners != null || slot.layers != null || now - slot.touchedAt < idleMs) keep.add(slot)
    }
    for (table in tables.values) table.entries.removeAll { (_, slot) -> slot !in keep && slot !in dirtyRecords }
  }

  /** Forgets a list in memory only (its source was not observed for its `gcTime`). */
  fun evictList(definition: ListDefinition, key: String): Unit = locked {
    val held = lists[definition.type] ?: return
    val slot = held[key] ?: return
    if (slot.listeners != null || slot.layers != null || slot.observed > 0 || slot in dirtyLists) return
    held.remove(key)
  }

  /**
   * Closes the store at once: writes already queued still reach the durable copy, then the copy
   * closes. Every later write is ignored.
   */
  fun close(): Deferred<Unit> = locked {
    closing?.let { return it }
    val flushed = flush()
    closed = true
    for (cleanup in cleanups.toList()) cleanup()
    cleanups.clear()
    DataRuntime.scope.async {
      flushed.await()
      try {
        persister?.close()
      } catch (error: Throwable) {
        currentCoroutineContext().ensureActive()
        reportError(error)
      }
      Unit
    }.also { closing = it }
  }
}

/** A list's state as the durable copy keeps it beside its ids (`{...state, ids, origin}` left out). */
private fun listJson(state: ListState): String {
  val rest = LinkedHashMap<String, Any?>()
  if (state.extra != null) rest["extra"] = state.extra
  if (state.next != null) rest["next"] = state.next
  rest["hasMore"] = state.hasMore
  rest["visited"] = state.visited
  rest["updatedAt"] = state.updatedAt
  return jsonOf(rest) ?: jsonOf(rest.apply { remove("extra") })!!
}

// ---- which store a call acts on (root.ts) -------------------------------------------------------

private var active: Store? = null

/** The store in scope on this thread; `withStoreAcross` carries it across a coroutine's suspensions. */
private val scoped = ThreadLocal<Store?>()

/** The store a call acts on: the one in scope (`withStore`), else the active one (made if none). */
fun currentStore(): Store = scoped.get() ?: locked { active ?: Store().also { active = it } }

/** The active store, if one was opened or made. */
fun activeStore(): Store? = locked { active }

/** Makes `store` the one calls act on (an account's). */
fun setActiveStore(store: Store?) = locked { active = store }

/** Runs `fn` with `store` in scope, across its suspensions (a server call's answer is written to its store). */
suspend fun <T> withStoreAcross(store: Store, fn: suspend () -> T): T =
  kotlinx.coroutines.withContext(scoped.asContextElement(store)) { fn() }

/** Runs `fn` with `store` in scope (synchronously, on this thread). */
fun <T> withStore(store: Store, fn: () -> T): T {
  val outer = scoped.get()
  scoped.set(store)
  try {
    return fn()
  } finally {
    scoped.set(outer)
  }
}
