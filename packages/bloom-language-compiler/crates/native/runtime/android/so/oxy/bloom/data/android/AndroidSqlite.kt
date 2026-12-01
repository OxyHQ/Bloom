// The data layer's durable copy on Android: `SqlitePersister` over the platform's own SQLite
// (`android.database.sqlite`, no native module), and the host's opening of an account's store.
// models.ts opens `bloom-data.db` the first time a model registers; on Kotlin the host has the
// `Context`, so it opens the store at launch, before a view reads a model:
//
//     override fun onCreate() { super.onCreate(); openBloomData(this) }
//
// (one file per account: `openBloomData(context, "bloom-data-$account.db")` when an account opens).
package so.oxy.bloom.data.android

import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import so.oxy.bloom.data.SqlDatabase
import so.oxy.bloom.data.SqlitePersister
import so.oxy.bloom.data.Store
import so.oxy.bloom.data.activeStore
import so.oxy.bloom.data.setActiveStore

/** `SqlDatabase` over Android's `SQLiteDatabase`. */
class AndroidSqlDatabase(private val db: SQLiteDatabase) : SqlDatabase {
  override fun exec(sql: String) = db.execSQL(sql)

  override fun run(sql: String, params: List<Any?>) = db.execSQL(sql, params.toTypedArray())

  /**
   * `rawQuery` binds every parameter as text. The persister's queries compare TEXT columns only
   * (type, id, key); a query comparing an INTEGER column must cast its parameter in SQL.
   */
  override fun all(sql: String, params: List<Any?>): List<List<Any?>> =
    db.rawQuery(sql, params.map { it?.toString() }.toTypedArray()).use { cursor ->
      val rows = ArrayList<List<Any?>>()
      while (cursor.moveToNext()) {
        rows.add(
          List(cursor.columnCount) { column ->
            when (cursor.getType(column)) {
              Cursor.FIELD_TYPE_NULL -> null
              Cursor.FIELD_TYPE_INTEGER -> cursor.getLong(column)
              Cursor.FIELD_TYPE_FLOAT -> cursor.getDouble(column)
              else -> cursor.getString(column)
            }
          },
        )
      }
      rows
    }

  override fun <T> transaction(work: () -> T): T {
    db.beginTransaction()
    try {
      val result = work()
      db.setTransactionSuccessful()
      return result
    } finally {
      db.endTransaction()
    }
  }

  override fun close() = db.close()
}

/**
 * Opens the store of the database file `name` (the app's private files), makes it the active one,
 * and returns it. The previous store closes: its queued writes reach its own file first.
 */
fun openBloomData(context: Context, name: String = "bloom-data.db"): Store {
  val app = context.applicationContext
  val store =
    Store(
      persister =
        SqlitePersister(
          open = {
            AndroidSqlDatabase(app.openOrCreateDatabase(name, Context.MODE_PRIVATE, null).also { it.enableWriteAheadLogging() })
          },
          remove = { app.deleteDatabase(name) },
        ),
    )
  val previous = activeStore()
  setActiveStore(store)
  previous?.close()
  return store
}
