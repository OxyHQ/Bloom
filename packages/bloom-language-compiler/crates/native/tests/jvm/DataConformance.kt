// The data layer's conformance on the JVM: each tests/data/<name>.scenario run over the Kotlin
// runtime (so.oxy.bloom.data, std/DataExterns.kt) must print its <name>.out, which the TypeScript
// runtime prints (test/data-conformance.test.ts, the reference, documents the commands). Time is
// virtual (a clock of timers, from 1000000 ms) and the coroutines run on one queue, drained after
// each command: the promise jobs' settle on the web.
@file:OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)

import java.io.File
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import so.oxy.bloom.data.DataClock
import so.oxy.bloom.data.DataEnvironment
import so.oxy.bloom.data.DataRuntime
import so.oxy.bloom.data.KeyedQueryObserver
import so.oxy.bloom.data.KeyedQueryOptions
import so.oxy.bloom.data.KeyedQueryView
import so.oxy.bloom.data.PagedQueryObserver
import so.oxy.bloom.data.PagedQueryOptions
import so.oxy.bloom.data.PagedValue
import so.oxy.bloom.data.hashKey
import so.oxy.bloom.data.jsNumber
import so.oxy.bloom.data.keyStartsWith
import so.oxy.bloom.data.queryCache
import so.oxy.bloom.std.TaskSignal
import so.oxy.bloom.std.queryCacheShared
import so.oxy.bloom.std.queryCancel
import so.oxy.bloom.std.queryFetch
import so.oxy.bloom.std.queryGet
import so.oxy.bloom.std.queryInvalidate
import so.oxy.bloom.std.queryMutationStarted
import so.oxy.bloom.std.queryOptimistic
import so.oxy.bloom.std.queryPending
import so.oxy.bloom.std.queryPrefetch
import so.oxy.bloom.std.queryRefetchKeys
import so.oxy.bloom.std.queryRemove
import so.oxy.bloom.std.queryRollback
import so.oxy.bloom.std.querySet
import so.oxy.bloom.std.queryUpdate
import so.oxy.bloom.data.PersistBatch
import so.oxy.bloom.data.Persister
import so.oxy.bloom.data.OpenOptions
import so.oxy.bloom.data.Store
import so.oxy.bloom.data.StoredList
import so.oxy.bloom.data.StoredRecord
import so.oxy.bloom.data.SqlDatabase
import so.oxy.bloom.data.SqlitePersister
import so.oxy.bloom.data.setActiveStore
import so.oxy.bloom.std.KeyPath
import so.oxy.bloom.std.SourceRecords
import so.oxy.bloom.std.SourcePage
import so.oxy.bloom.std.actionCall
import so.oxy.bloom.std.actionMake
import so.oxy.bloom.std.compareBy
import so.oxy.bloom.std.keyName
import so.oxy.bloom.std.modelAll
import so.oxy.bloom.std.modelDelete
import so.oxy.bloom.std.modelGet
import so.oxy.bloom.std.modelInsert
import so.oxy.bloom.std.modelRegister
import so.oxy.bloom.std.modelUpdate
import so.oxy.bloom.std.realtimeListen
import so.oxy.bloom.std.sourceMake
import so.oxy.bloom.std.sourceMore
import so.oxy.bloom.std.sourceRefresh

private const val T0 = 1_000_000.0

/** One thread's queue of dispatched coroutines: drained after each command. */
private class Loop : CoroutineDispatcher() {
  val queue = ArrayDeque<Runnable>()

  override fun dispatch(context: CoroutineContext, block: Runnable) {
    queue.addLast(block)
  }

  fun drain() {
    while (true) (queue.removeFirstOrNull() ?: return).run()
  }
}

/** Virtual time: timers fire in order of their time, then of their scheduling. */
private class VirtualClock(private val loop: Loop) : DataClock {
  var now = T0
  private var seq = 0L

  private class Timer(val at: Double, val seq: Long, val run: () -> Unit) {
    var cancelled = false
  }

  private val timers = mutableListOf<Timer>()

  override fun now(): Double = now

  override fun schedule(ms: Double, run: () -> Unit): () -> Unit {
    val timer = Timer(now + maxOf(ms, 0.0), seq++, run)
    timers.add(timer)
    return { timer.cancelled = true }
  }

  fun advance(ms: Double) {
    val target = now + ms
    while (true) {
      timers.removeAll { it.cancelled }
      val next = timers.filter { it.at <= target }.minWithOrNull(compareBy<Timer>({ it.at }, { it.seq })) ?: break
      timers.remove(next)
      now = next.at
      next.run()
      loop.drain()
    }
    now = target
  }
}

private class Call(val n: Int, val signal: TaskSignal) {
  var open = false
  val answer = CompletableDeferred<Any?>()
}

private class Fetcher(val name: String, val mode: String, val args: List<String>, val print: (String) -> Unit) {
  val calls = mutableListOf<Call>()

  suspend fun fetch(signal: TaskSignal, page: Any? = NO_PAGE): Any? {
    val n = calls.size + 1
    print("call $name #$n" + if (page === NO_PAGE) "" else " page=${show(page)}")
    val call = Call(n, signal)
    calls.add(call)
    return when (mode) {
      "value" -> parseJSON(args[0])
      "fail" -> throw Exception(args[0])
      "counter" -> "${args[0]}$n"
      "failthen" -> if (n <= args[0].toInt()) throw Exception("down") else parseJSON(args[1])
      else -> {
        call.open = true
        try {
          call.answer.await()
        } catch (error: CancellationException) {
          call.open = false
          throw error
        }
      }
    }
  }

  fun oldest(): Call? = calls.firstOrNull { it.open }

  companion object {
    val NO_PAGE = Any()
  }
}

/** A value as `JSON.stringify` writes it (`none` for no value). */
private fun show(value: Any?): String = if (value == null) "none" else json(value)

private fun json(value: Any?): String =
  when (value) {
    null -> "null"
    is String -> hashKey(listOf(value)).let { it.substring(1, it.length - 1) }
    is Boolean -> value.toString()
    is Number -> jsNumber(value.toDouble())
    is List<*> -> value.joinToString(",", "[", "]") { json(it) }
    is Map<*, *> -> value.entries.joinToString(",", "{", "}") { (k, v) -> "${json(k.toString())}:${json(v)}" }
    is PagedValue -> "{\"pages\":${json(value.pages)},\"pageParams\":${json(value.pageParams)}}"
    else -> json(value.toString())
  }

/** JSON as `JSON.parse` reads it: numbers are doubles, objects keep their order. */
private fun parseJSON(text: String): Any? = JsonReader(text).value().also { }

private class JsonReader(val s: String) {
  var i = 0

  fun value(): Any? {
    skip()
    return when (val c = s[i]) {
      '"' -> string()
      '[' -> {
        i++
        val out = ArrayList<Any?>()
        skip()
        if (s[i] == ']') i++.let { return out }
        while (true) {
          out.add(value())
          skip()
          if (s[i++] == ']') return out
        }
        @Suppress("UNREACHABLE_CODE") out
      }
      '{' -> {
        i++
        val out = LinkedHashMap<String, Any?>()
        skip()
        if (s[i] == '}') i++.let { return out }
        while (true) {
          skip()
          val k = string()
          skip()
          i++ // ':'
          out[k] = value()
          skip()
          if (s[i++] == '}') return out
        }
        @Suppress("UNREACHABLE_CODE") out
      }
      't' -> { i += 4; true }
      'f' -> { i += 5; false }
      'n' -> { i += 4; null }
      else -> {
        val start = i
        while (i < s.length && (s[i].isDigit() || s[i] in "+-.eE")) i++
        if (start == i) error("bad JSON at $i: $c")
        s.substring(start, i).toDouble()
      }
    }
  }

  fun string(): String {
    i++ // '"'
    val out = StringBuilder()
    while (s[i] != '"') {
      if (s[i] == '\\') {
        i++
        when (val e = s[i]) {
          'n' -> out.append('\n')
          't' -> out.append('\t')
          'r' -> out.append('\r')
          'u' -> { out.append(s.substring(i + 1, i + 5).toInt(16).toChar()); i += 4 }
          else -> out.append(e)
        }
      } else out.append(s[i])
      i++
    }
    i++
    return out.toString()
  }

  fun skip() {
    while (i < s.length && s[i].isWhitespace()) i++
  }
}

private fun outcome(error: Throwable): String =
  if (error is CancellationException) "cancelled" else "error ${error.message}"

/** A durable copy kept in memory: what one store writes, the next reads (as a relaunch would). */
private class MemoryPersister : Persister {
  val records = java.util.TreeMap<String, String>()
  val lists = java.util.TreeMap<String, Pair<List<String>, String>>()

  override suspend fun open(options: OpenOptions) {}

  override suspend fun readRecords(type: String, ids: List<String>): List<StoredRecord> =
    ids.mapNotNull { id -> records["$type/$id"]?.let { StoredRecord(id, it) } }

  override suspend fun readList(type: String, key: String, recordType: String): StoredList? {
    val (ids, json) = lists["$type/$key"] ?: return null
    return StoredList(ids, json, readRecords(recordType, ids))
  }

  override suspend fun write(batch: PersistBatch) {
    for (r in batch.records) if (r.json == null) records.remove("${r.type}/${r.id}") else records["${r.type}/${r.id}"] = r.json!!
    for (l in batch.lists) {
      if (l.ids == null || l.json == null) lists.remove("${l.type}/${l.key}") else lists["${l.type}/${l.key}"] = l.ids!! to l.json!!
    }
  }

  override suspend fun close() {}

  override suspend fun destroy() {
    records.clear()
    lists.clear()
  }
}

/** `SqlDatabase` over sqlite-jdbc: the persister's statements against a real SQLite file. */
private class JdbcSqlDatabase(path: String) : SqlDatabase {
  private val connection = java.sql.DriverManager.getConnection("jdbc:sqlite:$path")

  private fun bind(statement: java.sql.PreparedStatement, params: List<Any?>) =
    params.forEachIndexed { i, value -> statement.setObject(i + 1, value) }

  override fun exec(sql: String) {
    connection.createStatement().use { it.execute(sql) }
  }

  override fun run(sql: String, params: List<Any?>) {
    connection.prepareStatement(sql).use {
      bind(it, params)
      it.executeUpdate()
    }
  }

  override fun all(sql: String, params: List<Any?>): List<List<Any?>> =
    connection.prepareStatement(sql).use { statement ->
      bind(statement, params)
      statement.executeQuery().use { rows ->
        val out = ArrayList<List<Any?>>()
        while (rows.next()) out.add(List(rows.metaData.columnCount) { rows.getObject(it + 1) })
        out
      }
    }

  override fun <T> transaction(work: () -> T): T {
    connection.autoCommit = false
    try {
      val result = work()
      connection.commit()
      return result
    } catch (error: Throwable) {
      connection.rollback()
      throw error
    } finally {
      connection.autoCommit = true
    }
  }

  override fun close() = connection.close()
}

/** Which durable copy a scenario's `persister` makes: memory (the TS runner's), or a SQLite file. */
private var sqliteDir: java.io.File? = null

private class Socket : so.oxy.bloom.data.EventSocket {
  private val listeners = HashMap<String, LinkedHashSet<(Any?) -> Unit>>()

  override fun on(event: String, listener: (Any?) -> Unit) {
    listeners.getOrPut(event) { LinkedHashSet() }.add(listener)
  }

  override fun off(event: String, listener: (Any?) -> Unit) {
    listeners[event]?.remove(listener)
  }

  fun emit(event: String, payload: Any?) {
    for (listener in listeners[event]?.toList() ?: emptyList()) listener(payload)
  }
}

private class Model(val handle: Any?, val key: String)

private class Held(val keyed: KeyedQueryObserver?, val paged: PagedQueryObserver?, val stop: () -> Unit)

private fun runScenario(source: String): String {
  val loop = Loop()
  val clock = VirtualClock(loop)
  DataRuntime.install(CoroutineScope(SupervisorJob() + loop), clock)
  DataEnvironment.setOnline(true)
  DataEnvironment.setFocused(true)
  val out = StringBuilder()
  val print = { line: String -> out.append(line).append('\n'); Unit }
  val fetchers = HashMap<String, Fetcher>()
  val observers = LinkedHashMap<String, Held>()
  val ops = HashMap<String, Deferred<Any?>>()
  val captured = HashMap<String, Any?>()
  val cache = queryCacheShared()
  val persisters = HashMap<String, Persister>()
  val sqliteFiles = HashMap<String, File>()
  val stores = LinkedHashMap<String, Store>()
  val models = HashMap<String, Model>()
  val sources = HashMap<String, Any?>()
  val sockets = HashMap<String, Socket>()
  val listening = LinkedHashMap<String, () -> Unit>()
  fun model(id: String) = models[id] ?: error("no model $id")
  setActiveStore(null)

  fun fetcher(name: String) = fetchers[name] ?: error("no fetcher $name")

  fun start(id: String, work: suspend () -> Any?) {
    ops[id] = DataRuntime.scope.async(start = CoroutineStart.UNDISPATCHED) { work() }
  }

  fun options(key: List<Any?>, fetch: Fetcher, words: List<String>): KeyedQueryOptions {
    var o = KeyedQueryOptions(key = key, fetch = { signal -> fetch.fetch(signal) })
    for (word in words) {
      val name = word.substringBefore('=')
      val value = word.substringAfter('=', "")
      o =
        when (name) {
          "stale" -> o.copy(staleTime = value.toDouble())
          "gc" -> o.copy(gcTime = value.toDouble())
          "retry" -> o.copy(retry = value.toDouble())
          "interval" -> o.copy(refetchInterval = value.toDouble())
          "focus" -> o.copy(refetchOnFocus = value != "false")
          "enabled" -> o.copy(enabled = value != "false")
          "keep" -> o.copy(keepsPrevious = true)
          "select" -> o.copy(select = if (value == "count") ({ raw: Any? -> (raw as List<*>).size }) else ({ raw: Any? -> (raw as List<*>)[0] }))
          "placeholder" -> { val held = parseJSON(value); o.copy(placeholder = { _, _ -> held }) }
          "last" -> o
          else -> error("option $word")
        }
    }
    return o
  }

  fun flags(v: KeyedQueryView): String =
    (if (v.isLoading) " loading" else "") +
      (if (v.isStale) " stale" else "") +
      (if (v.isFetching) " fetching" else "") +
      (if (v.isRefetching) " refetching" else "") +
      (if (v.isPlaceholder) " placeholder" else "") +
      " error=${v.error?.message ?: "none"}" +
      " updated=${v.updatedAt?.let { "+" + jsNumber(it - T0) } ?: "none"}"

  @Suppress("UNCHECKED_CAST")
  for (raw in source.split('\n')) {
    val line = raw.trim()
    if (line.isEmpty() || line.startsWith("#")) continue
    print("> $line")
    val words = line.split(Regex("\\s+"))
    val command = words[0]
    val args = words.drop(1)
    val key = { parseJSON(args[0]) as List<Any?> }
    when (command) {
      "fetcher" -> fetchers[args[0]] = Fetcher(args[0], args[1], args.drop(2), print)
      "calls" -> {
        val f = fetcher(args[0])
        val aborted = f.calls.filter { it.signal.aborted }.joinToString("") { " #${it.n}" }.ifEmpty { " none" }
        val open = f.calls.filter { it.open }.joinToString("") { " #${it.n}" }.ifEmpty { " none" }
        print("${f.name}: ${f.calls.size} call(s); aborted:$aborted; open:$open")
      }
      "resolve", "reject" -> {
        val call = fetcher(args[0]).oldest()
        if (call == null) {
          print("no open call")
        } else {
          call.open = false
          if (command == "resolve") call.answer.complete(parseJSON(args[1]))
          else call.answer.completeExceptionally(Exception(args[1]))
        }
      }
      "observe" -> {
        val observer = KeyedQueryObserver(options(parseJSON(args[1]) as List<Any?>, fetcher(args[2]), args.drop(3)))
        val stop = observer.subscribe {}
        observer.sync()
        observers[args[0]] = Held(observer, null, stop)
      }
      "paged" -> {
        val f = fetcher(args[2])
        val last = args.drop(3).first { it.startsWith("last=") }.substring(5).toInt()
        val keyed = options(parseJSON(args[1]) as List<Any?>, f, args.drop(3))
        val observer =
          PagedQueryObserver(
            PagedQueryOptions(
              key = keyed.key,
              fetch = { page, signal -> f.fetch(signal, page) },
              initialPage = 0.0,
              nextPage = { _, pages -> if (pages.size <= last) pages.size.toDouble() else null },
              enabled = keyed.enabled,
              staleTime = keyed.staleTime,
              gcTime = keyed.gcTime,
              retry = keyed.retry,
              refetchOnFocus = keyed.refetchOnFocus,
            ),
          )
        val stop = observer.subscribe {}
        observer.sync()
        observers[args[0]] = Held(null, observer, stop)
      }
      "options" -> {
        val held = observers.getValue(args[0])
        held.keyed!!.setOptions(options(parseJSON(args[1]) as List<Any?>, fetcher(args[2]), args.drop(3)))
        held.keyed.sync()
      }
      "view" -> {
        val held = observers.getValue(args[0])
        if (held.keyed != null) {
          val v = held.keyed.view()
          print("${args[0]}: value=${show(v.value)}${flags(v)}")
        } else {
          val v = held.paged!!.view()
          print(
            "${args[0]}: pages=${json(v.pages)} params=${json(v.pageParams)}" +
              (if (v.hasMore) " more" else " end") + (if (v.isLoadingMore) " loadingMore" else "") + flags(v.query),
          )
        }
      }
      "drop" -> {
        val held = observers.remove(args[0])!!
        held.stop()
        held.keyed?.dispose()
        held.paged?.dispose()
      }
      "more", "refetch" -> {
        val held = observers.getValue(args[1])
        val handle = held.paged?.view()?.handle ?: held.keyed!!.view().handle
        // Data.bloom's `PagedQueryState.loadMore()` and `QueryState.refetch()`: the externs, and
        // the value the TS handle resolves with.
        if (command == "more") start(args[0]) { handle.loadMore().await() }
        else start(args[0]) { handle.refetch().await() }
      }
      "get" -> print("${args[0]} = ${show(queryGet<Any?>(cache, key()))}")
      "set" -> querySet<Any?>(cache, key(), parseJSON(args[1]))
      "update" ->
        if (args[1] == "none") queryUpdate<Any?>(cache, key()) { null }
        else {
          val item = parseJSON(args[2])
          queryUpdate<List<Any?>>(cache, key()) { old -> (old ?: emptyList()) + listOf(item) }
        }
      "invalidate" -> {
        val refetch = args.firstOrNull { it.startsWith("refetch=") }?.substring(8) ?: "active"
        queryInvalidate(cache, key(), args.contains("exact"), null, refetch)
      }
      "cancel" -> queryCancel(cache, key())
      "remove" -> queryRemove(cache, key())
      "holds" -> print("${args[0]} held: ${queryCache.holds(key())}")
      "hash" -> print(hashKey(key()))
      "prefix" -> print("${keyStartsWith(key(), parseJSON(args[1]) as List<Any?>)}")
      "capture" -> captured[args[0]] = queryGet<Any?>(cache, key())
      "same" -> print("same: ${queryGet<Any?>(cache, key()) === captured[args[0]]}")
      "fetch", "prefetch" -> {
        val f = fetcher(args[2])
        val stale = args.firstOrNull { it.startsWith("stale=") }?.substring(6)?.toDouble()
        val retry = args.firstOrNull { it.startsWith("retry=") }?.substring(6)?.toDouble()
        val k = parseJSON(args[1]) as List<Any?>
        if (command == "fetch") start(args[0]) { queryFetch(cache, k, { signal -> f.fetch(signal) }, stale, retry, true) }
        else start(args[0]) { queryPrefetch(cache, k, { signal -> f.fetch(signal) }, stale, retry, true); null }
      }
      "refetchkeys" -> {
        val k = parseJSON(args[1]) as List<Any?>
        start(args[0]) { queryRefetchKeys(cache, k); null }
      }
      "mutate" -> {
        val mutationKey = parseJSON(args[1]) as List<Any?>
        val input = parseJSON(args[2])
        val f = fetcher(args[3])
        val optimistic = args.firstOrNull { it.startsWith("optimistic=") }?.substring(11)
        start(args[0]) {
          // Data.bloom's `Mutation.callAsFunction`, over the same externs.
          val done = queryMutationStarted<Any?>(cache, mutationKey, input)
          var record: Any? = null
          if (optimistic != null) {
            val at = optimistic.indexOf("]:") + 1
            val target = parseJSON(optimistic.substring(0, at)) as List<Any?>
            val value = parseJSON(optimistic.substring(at + 1))
            record = queryOptimistic(cache) { queryUpdate<Any?>(cache, target) { value } }
          }
          try {
            val output = f.fetch(TaskSignal())
            done()
            output
          } catch (error: Throwable) {
            if (record != null) queryRollback(cache, record)
            done()
            throw error
          }
        }
      }
      "pendingargs" -> print("pending ${args[0]}: ${json(queryPending<Any?>(cache, key()))}")
      "await" -> {
        val op = ops[args[0]]
        print(
          "${args[0]}: " +
            when {
              op == null -> "unknown"
              !op.isCompleted -> "pending"
              else -> op.getCompletionExceptionOrNull()?.let { outcome(it) } ?: "ok ${show(op.getCompleted())}"
            },
        )
      }
      "advance" -> clock.advance(args[0].toDouble())
      "focus" -> DataEnvironment.setFocused(true)
      "blur" -> DataEnvironment.setFocused(false)
      "online" -> DataEnvironment.setOnline(true)
      "offline" -> DataEnvironment.setOnline(false)
      "persister" -> {
        val dir = sqliteDir
        if (dir == null) {
          persisters[args[0]] = MemoryPersister()
        } else {
          val file = File(dir, "${args[0]}.db").also { it.delete() }
          sqliteFiles[args[0]] = file
          persisters[args[0]] = SqlitePersister({ JdbcSqlDatabase(file.path) }, context = kotlin.coroutines.EmptyCoroutineContext)
        }
      }
      "store" -> {
        val store = Store(persister = args.getOrNull(1)?.let { persisters[it] })
        stores[args[0]] = store
        setActiveStore(store)
      }
      "closestore" -> stores[args[0]]?.close()
      "flushstore" -> {
        val store = stores.getValue(args[1])
        start(args[0]) { store.flush().await(); null }
      }
      "stored" -> {
        val p = persisters.getValue(args[0])
        if (p is MemoryPersister) {
          for ((k, json) in p.records) print("record $k: $json")
          for ((k, l) in p.lists) print("list $k: ${json(l.first)} ${l.second}")
        } else {
          // The file as another connection reads it: what the next launch would.
          val db = JdbcSqlDatabase(sqliteFiles.getValue(args[0]).path)
          val records = db.all("SELECT type, id, json FROM bloom_records", emptyList()).map { "${it[0]}/${it[1]}" to it[2] as String }
          val lists = db.all("SELECT type, key, ids, json FROM bloom_lists", emptyList()).map { "${it[0]}/${it[1]}" to "${it[2]} ${it[3]}" }
          db.close()
          for ((k, json) in records.sortedBy { it.first }) print("record $k: $json")
          for ((k, l) in lists.sortedBy { it.first }) print("list $k: $l")
        }
      }
      "model" -> {
        val field = args[2]
        val key = KeyPath<Any?, String>(field) { (it as Map<*, *>)[field] as String }
        models[args[0]] = Model(modelRegister(args[1], key, args[3] == "persist"), field)
      }
      "insert" -> modelInsert(model(args[0]).handle, parseJSON(args[1]) as List<Any?>)
      "record" -> print("${args[0]}/${args[1]} = ${show(modelGet<Any?>(model(args[0]).handle, args[1]))}")
      "change" -> {
        val fields = parseJSON(args[2]) as Map<*, *>
        val changed = modelUpdate<Any?>(model(args[0]).handle, args[1]) { n -> LinkedHashMap(n as Map<*, *>).apply { putAll(fields) } }
        print("changed: $changed")
      }
      "delete" -> print("deleted: ${modelDelete(model(args[0]).handle, args[1])}")
      "all" -> print("${args[0]}: ${json(modelAll<Any?>(model(args[0]).handle))}")
      "sorted" -> {
        val m = model(args[0])
        val sorted = modelAll<Any?>(m.handle).sortedWith(compareBy(args[1], args[2] == "reverse"))
        print("sorted: ${json(sorted.map { (it as Map<*, *>)[m.key] })}")
      }
      "keyname" -> {
        val path = if (args[0] == "none") null else KeyPath<Any?, Any?>(args[0]) { null }
        print("keyName: ${show(keyName(path))}")
      }
      "action" -> {
        val m = model(args[1])
        val key = args[2]
        val fields = parseJSON(args[3])
        val f = fetcher(args[4])
        val run =
          actionMake<Any?, Any?>(
            "change",
            { partial ->
              modelUpdate<Any?>(m.handle, key) { n -> LinkedHashMap(n as Map<*, *>).apply { putAll(partial as Map<*, *>) } }
            },
          ) { _ -> f.fetch(TaskSignal()) }
        start(args[0]) { actionCall<Any?, Any?>(run, fields) }
      }
      "source" -> {
        val m = model(args[1])
        val f = fetcher(args[3])
        sources[args[0]] =
          sourceMake<Any?>(m.handle, args[2]) { cursor, signal ->
            val page = f.fetch(signal, cursor ?: Fetcher.NO_PAGE) as Map<*, *>
            SourcePage(page["items"] as List<Any?>, page["next"] as String?)
          }
      }
      "refreshsource", "moresource" -> {
        val handle = sources[args[1]]
        if (command == "refreshsource") start(args[0]) { sourceRefresh(handle); null } else start(args[0]) { sourceMore(handle); null }
      }
      "sourceids" -> {
        val handle = sources[args[0]] as SourceRecords
        print("${args[0]}: ${show(handle.source.list.get(handle.name)?.ids)}")
      }
      "socket" -> sockets[args[0]] = Socket()
      "listen" -> {
        val m = model(args[3])
        listening[args[0]] = realtimeListen(sockets.getValue(args[1]), mapOf(args[2] to { payload: Any? -> modelInsert(m.handle, listOf(payload)) }))
      }
      "emit" -> sockets.getValue(args[0]).emit(args[1], parseJSON(args[2]))
      "unlisten" -> listening[args[0]]?.invoke()
      else -> error("unknown command: $line")
    }
    loop.drain()
  }
  for (held in observers.values) {
    held.stop()
    held.keyed?.dispose()
    held.paged?.dispose()
  }
  for (stop in listening.values) stop()
  for (store in stores.values) store.close()
  loop.drain()
  setActiveStore(null)
  queryCache.clear()
  loop.drain()
  return out.toString()
}

/**
 * No app code runs under the data layer's lock: a fetch that waits on another thread's read of the
 * cache, and a listener that does, both finish (a fetch or listener called under the lock would
 * wait for its own lock, here until the timeout). JVM-only: the web has one thread.
 */
private fun threads(): Boolean {
  DataRuntime.install(CoroutineScope(SupervisorJob() + kotlinx.coroutines.Dispatchers.Default), so.oxy.bloom.data.SystemClock)
  val cache = queryCache
  fun otherThreadReads(): String {
    val done = java.util.concurrent.CountDownLatch(1)
    kotlin.concurrent.thread {
      cache.get(listOf("threads", "other"))
      cache.state(listOf("threads", "other"))
      done.countDown()
    }
    return if (done.await(5, java.util.concurrent.TimeUnit.SECONDS)) "ok" else "blocked by the lock"
  }
  // A reader's `sync()` decides its read under the lock; the fetch starts once it is released.
  val read = java.util.concurrent.CompletableFuture<String>()
  val reader = KeyedQueryObserver(KeyedQueryOptions(key = listOf("threads", "fetch"), fetch = { _ -> read.complete(otherThreadReads()) }))
  val stopReader = reader.subscribe {}
  reader.sync()
  val fetched = runCatching { read.get(10, java.util.concurrent.TimeUnit.SECONDS) }.getOrDefault("timed out")
  stopReader()
  reader.dispose()
  var heard = "not told"
  val observer = KeyedQueryObserver(KeyedQueryOptions(key = listOf("threads", "listen"), fetch = { _ -> null }, enabled = false))
  val stop = observer.subscribe { heard = otherThreadReads() }
  cache.set(listOf("threads", "listen"), "v")
  stop()
  observer.dispose()
  // The app's code a store or cache write calls: a batch (a realtime handler), an updater, an entity's change.
  val store = Store()
  setActiveStore(store)
  val batched = store.batch { otherThreadReads() }
  var updated = "not called"
  cache.update(listOf("threads", "update")) { updated = otherThreadReads(); "v" }
  val notes = modelRegister("ThreadNote", KeyPath<Any?, String>("id") { (it as Map<*, *>)["id"] as String }, false)
  modelInsert(notes, listOf(mapOf("id" to "1")))
  var changed = "not called"
  modelUpdate<Any?>(notes, "1") { changed = otherThreadReads(); it }
  // An action's answer is written to the store it was called in, though another became active meanwhile.
  val gate = CompletableDeferred<Unit>()
  val call =
    actionMake<Any?, Any?>("thread-action", null) { _ ->
      gate.await()
      modelInsert(notes, listOf(mapOf("id" to "2")))
    }
  val done = DataRuntime.scope.async(start = CoroutineStart.UNDISPATCHED) { actionCall<Any?, Any?>(call, null) }
  setActiveStore(Store())
  gate.complete(Unit)
  kotlinx.coroutines.runBlocking { kotlinx.coroutines.withTimeoutOrNull(10_000) { done.await() } }
  val landed = if (so.oxy.bloom.data.withStore(store) { modelGet<Any?>(notes, "2") } != null) "ok" else "in another store"
  setActiveStore(null)
  cache.clear()
  println(
    "data-conformance: threads: a fetch reads on another thread: $fetched; a listener does: $heard; " +
      "a batch: $batched; an updater: $updated; an entity change: $changed; an action's answer in its store: $landed",
  )
  return listOf(fetched, heard, batched, updated, changed, landed).all { it == "ok" }
}

fun main(args: Array<String>) {
  val dir = File(args[0])
  var failed = 0
  val scenarios = dir.listFiles { f -> f.name.endsWith(".scenario") }!!.sortedBy { it.name }
  for (file in scenarios) {
    val got = runScenario(file.readText())
    val want = File(dir, file.name.removeSuffix(".scenario") + ".out").readText()
    if (got == want) {
      println("data-conformance: ${file.name} ok")
      continue
    }
    failed++
    val g = got.lines()
    val w = want.lines()
    val at = g.indices.firstOrNull { it >= w.size || g[it] != w[it] } ?: w.size
    println("data-conformance: ${file.name} differs from the TypeScript runtime's at line ${at + 1}:")
    for (i in maxOf(0, at - 4)..minOf(maxOf(g.size, w.size) - 1, at + 2)) {
      println("  ts : ${w.getOrNull(i) ?: ""}")
      println("  jvm: ${g.getOrNull(i) ?: ""}")
    }
  }
  println("data-conformance: ${scenarios.size - failed} of ${scenarios.size} scenarios print what TypeScript prints")
  // The scenarios with a durable copy again, over SQLite (SqlitePersister's statements on a real file).
  if (runCatching { Class.forName("org.sqlite.JDBC") }.isSuccess) {
    val dir = java.nio.file.Files.createTempDirectory("bloom-data-sqlite").toFile()
    sqliteDir = dir
    for (file in scenarios.filter { it.readText().contains("\npersister ") || it.readText().startsWith("persister ") }) {
      val got = runScenario(file.readText())
      val want = File(dir.parentFile.let { file.parentFile }, file.name.removeSuffix(".scenario") + ".out").readText()
      if (got == want) {
        println("data-conformance: ${file.name} on SQLite ok")
      } else {
        failed++
        val at = got.lines().indices.firstOrNull { it >= want.lines().size || got.lines()[it] != want.lines()[it] } ?: 0
        println("data-conformance: ${file.name} on SQLite differs at line ${at + 1}:\n  ts : ${want.lines().getOrNull(at)}\n  jvm: ${got.lines().getOrNull(at)}")
      }
    }
    sqliteDir = null
    dir.deleteRecursively()
  } else {
    println("data-conformance: SQLite: no sqlite-jdbc on the classpath; the persister's statements were not run")
    // scripts/data-conformance.sh always gives it: there, a missing jar fails.
    if (System.getProperty("bloom.data.sqlite") == "required") failed++
  }
  val threaded = threads()
  kotlin.system.exitProcess(if (failed > 0 || !threaded) 1 else 0)
}
