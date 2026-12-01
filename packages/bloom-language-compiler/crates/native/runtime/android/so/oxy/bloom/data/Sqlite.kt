// The durable copy in one SQLite file (`@oxy.so/bloom-data/sqlite`'s `sqlitePersister`, its form for a
// SQLite with no JSON functions, as Android's own before API 34): records as JSON by type and id, each
// list as one row of ordered ids, the same three tables. Opening is the schema and one read; a write
// is one transaction of multi-row statements. The database is reached through `SqlDatabase`
// (Android's `SQLiteDatabase` in AndroidSqlite.kt; the JVM harness's JDBC), on one thread of its own.
package so.oxy.bloom.data

import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The part of a SQLite database the persister uses. Every call is synchronous. */
interface SqlDatabase {
  /** One statement with no result. */
  fun exec(sql: String)

  /** One statement with parameters (strings, numbers, `null`) and no result. */
  fun run(sql: String, params: List<Any?>)

  /** The rows of a query, each its columns' values in the order selected. */
  fun all(sql: String, params: List<Any?>): List<List<Any?>>

  fun <T> transaction(work: () -> T): T

  fun close()
}

private val SCHEMA =
  listOf(
    """CREATE TABLE IF NOT EXISTS bloom_records (
  type TEXT NOT NULL,
  id TEXT NOT NULL,
  json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (type, id)
) WITHOUT ROWID""",
    """CREATE TABLE IF NOT EXISTS bloom_lists (
  type TEXT NOT NULL,
  key TEXT NOT NULL,
  ids TEXT NOT NULL,
  json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (type, key)
) WITHOUT ROWID""",
    """CREATE TABLE IF NOT EXISTS bloom_versions (
  type TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL
) WITHOUT ROWID""",
  )

/** SQLite caps bound parameters per statement (999 before 3.32): reads by id and writes go in chunks. */
private const val CHUNK = 200

private fun marks(count: Int) = List(count) { "?" }.joinToString(", ")

/** A list row's ids, or `null` when they are not a JSON array. */
private fun parseIds(text: String): List<String>? =
  (runCatching { parseJson(text) }.getOrNull() as? List<*>)?.filterIsInstance<String>()

/**
 * A `Persister` over one SQLite database, opened by `open` on first use. `remove` deletes the file
 * (`destroy` empties it without one). Its statements run on `context` (one IO thread by default).
 */
class SqlitePersister(
  private val open: () -> SqlDatabase,
  private val remove: (() -> Unit)? = null,
  private val context: CoroutineContext = Dispatchers.IO.limitedParallelism(1),
) : Persister {
  private var database: SqlDatabase? = null
  /** Rows older than this go with the first write, so opening stays short. */
  private var pruneBefore: Double? = null
  /** The types the prune spares. */
  private var keep: List<String> = emptyList()

  private fun db(): SqlDatabase = database ?: open().also { database = it }

  private suspend fun <T> sql(work: (SqlDatabase) -> T): T = withContext(context) { work(db()) }

  override suspend fun open(options: OpenOptions) = sql { db ->
    for (statement in SCHEMA) db.exec(statement)
    val stored = db.all("SELECT type, version FROM bloom_versions", emptyList()).associate { it[0] as String to (it[1] as Number).toInt() }
    val changed = options.versions.filter { (type, version) -> stored[type] != version }
    if (changed.isNotEmpty()) {
      db.transaction {
        for ((type, version) in changed) {
          db.run("DELETE FROM bloom_records WHERE type = ?", listOf(type))
          db.run("INSERT OR REPLACE INTO bloom_versions (type, version) VALUES (?, ?)", listOf(type, version.toLong()))
        }
      }
    }
    pruneBefore = dataNow() - options.maxAgeMs
    keep = options.keep
  }

  private fun readRecords(db: SqlDatabase, type: String, ids: List<String>): List<StoredRecord> =
    ids.chunked(CHUNK).flatMap { chunk ->
      db.all("SELECT id, json FROM bloom_records WHERE type = ? AND id IN (${marks(chunk.size)})", listOf(type) + chunk)
        .map { StoredRecord(it[0] as String, it[1] as String) }
    }

  override suspend fun readRecords(type: String, ids: List<String>): List<StoredRecord> = sql { db -> readRecords(db, type, ids) }

  override suspend fun readList(type: String, key: String, recordType: String): StoredList? = sql { db ->
    val row = db.all("SELECT ids, json FROM bloom_lists WHERE type = ? AND key = ?", listOf(type, key)).firstOrNull()
    val ids = row?.let { parseIds(it[0] as String) }
    if (row == null || ids == null) null else StoredList(ids, row[1] as String, readRecords(db, recordType, ids))
  }

  override suspend fun write(batch: PersistBatch) = sql { db ->
    val cutoff = pruneBefore
    if (batch.records.isEmpty() && batch.lists.isEmpty() && cutoff == null) return@sql
    val now = dataNow().toLong()
    val upserts = batch.records.filter { it.json != null }
    val deletes = batch.records.filter { it.json == null }.groupBy({ it.type }, { it.id })
    db.transaction {
      if (cutoff != null) {
        pruneBefore = null
        // With no kept type this is `NOT IN ()`, which SQLite accepts (an empty list matches nothing).
        db.run("DELETE FROM bloom_records WHERE updated_at < ? AND type NOT IN (${marks(keep.size)})", listOf(cutoff.toLong()) + keep)
        db.run("DELETE FROM bloom_lists WHERE updated_at < ?", listOf(cutoff.toLong()))
      }
      for (chunk in upserts.chunked(CHUNK)) {
        db.run(
          "INSERT OR REPLACE INTO bloom_records (type, id, json, updated_at) VALUES ${List(chunk.size) { "(?, ?, ?, ?)" }.joinToString(", ")}",
          chunk.flatMap { listOf(it.type, it.id, it.json, now) },
        )
      }
      for ((type, ids) in deletes) {
        for (chunk in ids.chunked(CHUNK)) {
          db.run("DELETE FROM bloom_records WHERE type = ? AND id IN (${marks(chunk.size)})", listOf(type) + chunk)
        }
      }
      for (list in batch.lists) {
        if (list.ids == null || list.json == null) {
          db.run("DELETE FROM bloom_lists WHERE type = ? AND key = ?", listOf(list.type, list.key))
        } else {
          db.run(
            "INSERT OR REPLACE INTO bloom_lists (type, key, ids, json, updated_at) VALUES (?, ?, ?, ?, ?)",
            listOf(list.type, list.key, jsonOf(list.ids), list.json, now),
          )
        }
      }
    }
  }

  override suspend fun close() {
    withContext(context) {
      database?.close()
      database = null
    }
  }

  override suspend fun destroy() {
    val remove = remove
    if (remove != null) {
      close()
      withContext(context) { remove() }
      return
    }
    sql { db ->
      for (statement in SCHEMA) db.exec(statement)
      for (table in listOf("bloom_records", "bloom_lists", "bloom_versions")) db.exec("DELETE FROM $table")
    }
    close()
  }
}
