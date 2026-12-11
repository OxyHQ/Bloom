// Records of one type and lists of their ids (`@oxy.so/bloom-data`'s entity.ts): every method acts on
// the store in scope (`currentStore`), the active account's outside a scope.
package so.oxy.bloom.data

import kotlinx.coroutines.Deferred

/** Records of one type, by id. */
class Entity internal constructor(val definition: EntityDefinition) {
  /** The record as readers see it, or `null`. */
  fun get(id: String): Any? = currentStore().read(definition, id)

  /** Stores records as the server sent them (replacing the held ones, sharing what is equal). */
  fun put(records: List<Any>) {
    val store = currentStore()
    store.batch { for (record in records) store.put(definition, record) }
  }

  /** Replaces a held record by what `next` gives (`null`: removes it). Inside `optimistic`, the action's layer. */
  fun update(id: String, next: (Any) -> Any?): Boolean {
    val store = currentStore()
    // `next` is the caller's: it runs with no lock held.
    val current = store.read(definition, id) ?: return false
    return store.replace(definition, id, next(current))
  }

  /** Removes the record from memory, disk and every list of this entity. */
  fun remove(id: String): Boolean = currentStore().remove(definition, id)

  /** Reads records from the durable copy into memory (never over memory). */
  suspend fun load(ids: List<String>) = currentStore().hydrate(definition, ids)
}

/** `encode`/`decode`: how the durable copy writes a record and reads it back (JSON-shaped records by default; a struct's `Codable` coder). */
fun entity(
  type: String,
  id: (Any) -> String?,
  persist: Boolean,
  expires: Boolean = true,
  encode: (Any) -> String? = ::jsonOf,
  decode: (String) -> Any? = ::parseJson,
): Entity {
  val definition = EntityDefinition(type, id, if (persist) 1 else null, expires, encode, decode)
  registerDefinition(definition)
  return Entity(definition)
}

/** Ordered ids into an entity, per key. */
class EntityList internal constructor(val definition: ListDefinition) {
  /** The key's list as readers see it (with any optimistic layer over it). */
  fun get(key: String): ListState? = currentStore().listSlot(definition, key)?.state

  /** Writes a key's list from its own state, beneath any layer. */
  fun set(key: String, next: (ListState?) -> ListState?) {
    val store = currentStore()
    val slot = store.listSlot(definition, key, true)!!
    store.setList(slot, next(locked { slot.base }))
  }

  /** Puts ids at `at` (default: the end), skipping those held; inside `optimistic`, the action's layer. */
  fun insert(key: String, ids: List<String>, at: Int? = null) = currentStore().changeList(definition, key, ListOp.Insert(ids, at))

  fun remove(key: String, ids: List<String>) = currentStore().changeList(definition, key, ListOp.Remove(ids))

  fun move(key: String, id: String, to: Int) = currentStore().changeList(definition, key, ListOp.Move(id, to))

  /** Reads a key's list and its records from the durable copy, unless memory holds it. */
  fun load(key: String): Deferred<Boolean> = currentStore().hydrateList(definition, key)
}

fun list(type: String, of: Entity, persist: Boolean): EntityList {
  val definition = ListDefinition(type, of.definition) { persist }
  registerDefinition(definition)
  return EntityList(definition)
}
