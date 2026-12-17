// `HTTPClient.stream` and `.streamLines` (stdlib/Bloom/HTTP.bloom) on the Kotlin backend, through the
// runtime's `HttpExterns.kt` over a real socket: the chunks reach the program while the server is still
// writing, a character split across two chunks is whole, lines are whole across chunks, a status outside
// 200–299 is an `HTTPError` with its body, and a cancelled call closes the connection; `streamBytes` hands a local model's answer on
// as bytes after its head, whatever its status, and `reachable` tells a server that answers from a port where nothing listens.
import bloom.httpjvm.streams.AuthSession
import bloom.httpjvm.streams.authBurst
import bloom.httpjvm.streams.authEquality
import bloom.httpjvm.streams.authGet
import bloom.httpjvm.streams.authPlain
import bloom.httpjvm.streams.authPost
import bloom.httpjvm.streams.authStream
import bloom.httpjvm.streams.failure
import bloom.httpjvm.streams.readChunks
import bloom.httpjvm.streams.readLines
import bloom.httpjvm.streams.uploadFailure
import bloom.httpjvm.streams.uploaded
import bloom.httpjvm.streams.uploadedMany
import bloom.httpjvm.streams.relayBytes
import bloom.httpjvm.streams.answers
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import so.oxy.bloom.std.BloomError
import so.oxy.bloom.std.TaskSignal

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("http-stream: $what is $got, expected $want")
  }
}

fun main() {
  val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
  val finished = CountDownLatch(1)
  val disconnected = CountDownLatch(1)
  // The program has the first chunk in its hands: /slow writes the rest only then.
  val firstHeard = CountDownLatch(1)
  // Whether the program had it while the server was still writing (the server waited for it, not the other way round).
  val heardWhileWriting = java.util.concurrent.atomic.AtomicBoolean(false)
  // The body of /slow: written in three flushes, the second splitting "é" (two bytes) across the flush. The server writes the
  // rest once the program has the first chunk, so the test asks what it means (the chunk came before the body was done) and not
  // how fast it came: a cold JVM on a busy runner may take longer than any fixed time to open the connection.
  server.createContext("/slow") { exchange ->
    exchange.responseHeaders.add("content-type", "text/event-stream")
    exchange.sendResponseHeaders(200, 0)
    val out = exchange.responseBody
    val bytes = "data: café\n\ndata: two\n".toByteArray(Charsets.UTF_8)
    val cut = bytes.indexOf(0xC3.toByte()) + 1
    out.write(bytes, 0, cut); out.flush()
    // A client that held the body until the end never says it heard the first chunk: the server goes on after the wait.
    heardWhileWriting.set(firstHeard.await(30, TimeUnit.SECONDS))
    out.write(bytes, cut, bytes.size - cut); out.flush()
    out.write("data: three".toByteArray()); out.flush()
    out.close()
    finished.countDown()
  }
  server.createContext("/lines") { exchange ->
    exchange.sendResponseHeaders(200, 0)
    val out = exchange.responseBody
    out.write("a: 1\r\nb".toByteArray()); out.flush()
    Thread.sleep(150)
    out.write(": 2\r\n\r\nc: 3".toByteArray()); out.flush()
    out.close()
  }
  server.createContext("/missing") { exchange ->
    val body = """{"error":"nope"}""".toByteArray()
    exchange.sendResponseHeaders(404, body.size.toLong())
    exchange.responseBody.use { it.write(body) }
  }
  // /upload: what a multipart request carried, answered back as text (the headers and fields it held, the file part's name and its bytes' size).
  val uploads = mutableListOf<Map<String, String>>()
  server.createContext("/upload") { exchange ->
    val type = exchange.requestHeaders.getFirst("Content-Type") ?: ""
    val body = exchange.requestBody.readBytes()
    val boundary = "--" + type.substringAfter("boundary=")
    val text = String(body, Charsets.ISO_8859_1)
    val parts = text.split(boundary).filter { it.contains("Content-Disposition") }
    val held = mutableMapOf("method" to exchange.requestMethod, "auth" to (exchange.requestHeaders.getFirst("Authorization") ?: ""),
      "multipart" to type.startsWith("multipart/form-data; boundary=").toString())
    for (part in parts) {
      val head = part.substringBefore("\r\n\r\n")
      val data = part.substringAfter("\r\n\r\n").removeSuffix("\r\n")
      val name = Regex("name=\"([^\"]*)\"").find(head)?.groupValues?.get(1) ?: continue
      if (head.contains("filename=")) {
        held["file"] = name
        held["filename"] = Regex("filename=\"([^\"]*)\"").find(head)!!.groupValues[1]
        held["filetype"] = Regex("Content-Type: ([^\r\n]*)").find(head)!!.groupValues[1]
        held["filebytes"] = data.length.toString()
        held["filehead"] = data.take(4)
      } else held["field:$name"] = data
    }
    uploads.add(held)
    val reply = "ok ${held["file"]} ${held["filename"]} ${held["filebytes"]}".toByteArray()
    exchange.sendResponseHeaders(200, reply.size.toLong())
    exchange.responseBody.use { it.write(reply) }
  }
  // /uploads: every file part of a multipart request in order (field, name, type, size), and its text fields, answered back as text.
  server.createContext("/uploads") { exchange ->
    val type = exchange.requestHeaders.getFirst("Content-Type") ?: ""
    val body = exchange.requestBody.readBytes()
    val boundary = "--" + type.substringAfter("boundary=")
    val text = String(body, Charsets.ISO_8859_1)
    val seen = mutableListOf<String>()
    for (part in text.split(boundary).filter { it.contains("Content-Disposition") }) {
      val head = part.substringBefore("\r\n\r\n")
      val data = part.substringAfter("\r\n\r\n").removeSuffix("\r\n")
      val name = Regex("name=\"([^\"]*)\"").find(head)?.groupValues?.get(1) ?: continue
      val filename = Regex("filename=\"([^\"]*)\"").find(head)?.groupValues?.get(1)
      if (filename != null) {
        val fileType = Regex("Content-Type: ([^\r\n]*)").find(head)!!.groupValues[1]
        seen.add("$name:$filename:$fileType:${data.length}")
      } else seen.add("$name=$data")
    }
    val reply = seen.joinToString(" ").toByteArray()
    exchange.sendResponseHeaders(200, reply.size.toLong())
    exchange.responseBody.use { it.write(reply) }
  }
  server.createContext("/refuse") { exchange ->
    exchange.requestBody.readBytes()
    val body = "too big".toByteArray()
    exchange.sendResponseHeaders(413, body.size.toLong())
    exchange.responseBody.use { it.write(body) }
  }
  // Never ends: the client has to be the one that leaves.
  server.createContext("/endless") { exchange ->
    exchange.sendResponseHeaders(200, 0)
    val out = exchange.responseBody
    try {
      out.write("tick\n".toByteArray()); out.flush()
      while (true) { Thread.sleep(100); out.write("tick\n".toByteArray()); out.flush() }
    } catch (_: Exception) {
      disconnected.countDown()
    }
  }
  // A local model's endpoint: the head, then the body written in two flushes that cut "é" (two bytes) in half; the posted body echoed.
  server.createContext("/v1/chat/completions") { exchange ->
    val posted = exchange.requestBody.readBytes().toString(Charsets.UTF_8)
    exchange.responseHeaders.add("content-type", "text/event-stream")
    exchange.responseHeaders.add("x-posted", posted)
    exchange.sendResponseHeaders(200, 0)
    val out = exchange.responseBody
    val bytes = "data: café\n\n".toByteArray(Charsets.UTF_8)
    val cut = bytes.indexOf(0xC3.toByte()) + 1
    out.write(bytes, 0, cut); out.flush()
    Thread.sleep(150)
    out.write(bytes, cut, bytes.size - cut); out.flush()
    out.close()
  }
  server.start()
  val base = "http://127.0.0.1:${server.address.port}/"
  runBlocking {
    // 1. The first chunk is in the program's hands before the server has finished writing.
    val arrivals = mutableListOf<String>()
    val status = readChunks(base, "slow", null) {
      arrivals.add(it)
      firstHeard.countDown()
    }
    check("a streamed status", status, 200L)
    check("the chunks joined are the body, the split character whole", arrivals.joinToString(""), "data: café\n\ndata: two\ndata: three")
    check("a chunk is never a half character", arrivals.all { !it.contains('�') }, true)
    check("the first chunk arrives while the server is still writing", heardWhileWriting.get(), true)
    check("the body arrives in more than one piece", arrivals.size >= 2, true)
    // 2. Lines are whole across chunks (\r\n and \n), and an unfinished last line comes at the end.
    val lines = mutableListOf<String>()
    check("a line-read status", readLines(base, "lines", null) { lines.add(it) }, 200L)
    check("lines across chunks", lines, listOf("a: 1", "b: 2", "", "c: 3"))
    // 3. A status outside 200-299 is an HTTPError with its body whole, and no chunk.
    check("an error status and body", failure(base, "missing"), "404 {\"error\":\"nope\"}")
    // 5. An upload: the fields, the headers, the file part with its name and type, its bytes whole, and the progress up to 1.
    val file = java.io.File.createTempFile("bloom-upload", ".m4a")
    val content = ByteArray(100_000) { (it % 251).toByte() }
    content[0] = 'f'.code.toByte(); content[1] = 't'.code.toByte(); content[2] = 'y'.code.toByte(); content[3] = 'p'.code.toByte()
    file.writeBytes(content)
    val shares = mutableListOf<Double>()
    check("an upload's reply", uploaded(base, "upload", file.toURI().toString()) { shares.add(it) }, "200 ok file dictation.m4a 100000")
    val held = uploads.last()
    check("an upload is a POST", held["method"], "POST")
    check("an upload is multipart/form-data", held["multipart"], "true")
    check("an upload carries the client's headers", held["auth"], "Bearer abc")
    check("an upload carries the text fields", held["field:language"], "es")
    check("an upload's file part has its name and type", listOf(held["filename"], held["filetype"]), listOf("dictation.m4a", "audio/mp4"))
    check("an upload's file part is the file's bytes whole", listOf(held["filebytes"], held["filehead"]), listOf("100000", "ftyp"))
    check("the progress runs from 0 to 1 and never goes back", shares.first() == 0.0 && shares.last() == 1.0 && shares.zipWithNext().all { it.first <= it.second }, true)
    check("the progress is heard in steps while the file goes", shares.size >= 4, true)
    check("an upload refused has the status and body", uploadFailure(base, "refuse", file.toURI().toString()), "413 too big")
    check("a file that is not there fails", uploadFailure(base, "upload", file.toURI().toString().replace(".m4a", ".nowhere")).startsWith("other"), true)
    // 6. Several files in one request: the fields first, then each file its own part, in order, with its name, type and bytes whole.
    val second = java.io.File.createTempFile("bloom-upload", ".jpg")
    second.writeBytes(ByteArray(3_000) { 7 })
    val manyShares = mutableListOf<Double>()
    check(
      "several files go as one form, in order",
      uploadedMany(base, "uploads", file.toURI().toString(), second.toURI().toString()) { manyShares.add(it) },
      "200 folder=properties images:image0.jpg:image/jpeg:100000 images:image1.jpg:image/jpeg:3000",
    )
    check("several files' progress runs from 0 to 1", manyShares.first() == 0.0 && manyShares.last() == 1.0 && manyShares.zipWithNext().all { it.first <= it.second }, true)
    second.delete()
    file.delete()
    // 7. `streamBytes` (a local model's relay): the head first, then the body as bytes, the cut character's halves as they came; a status
    // outside 200-299 is no error, its body streamed. `reachable`: a server that answers anything, and a port where nothing listens.
    val events = mutableListOf<String>()
    val relayed = mutableListOf<Long>()
    check("a relayed status", relayBytes(base, "v1/chat/completions", "{\"stream\":true}", { events.add(it) }) { relayed.addAll(it) }, 200L)
    check("the head comes first", events.first(), "head 200 text/event-stream")
    check("the body arrives in more than one chunk", events.count { it == "chunk" } >= 2, true)
    check("the bytes joined are the body", ByteArray(relayed.size) { relayed[it].toByte() }.toString(Charsets.UTF_8), "data: café\n\n")
    val missing = mutableListOf<Long>()
    val missingEvents = mutableListOf<String>()
    check("a relayed 404", relayBytes(base, "missing", "", { missingEvents.add(it) }) { missing.addAll(it) }, 404L)
    check("a 404's head", missingEvents.first().startsWith("head 404"), true)
    check("a 404's body is streamed", ByteArray(missing.size) { missing[it].toByte() }.toString(Charsets.UTF_8), "{\"error\":\"nope\"}")
    check("a server that answers is reachable", answers(base + "refuse"), true)
    val dead = java.net.ServerSocket(0).let { val port = it.localPort; it.close(); port }
    check("a port where nothing listens is not", answers("http://127.0.0.1:$dead/v1/models"), false)
    // 4. Cancelling the call closes the connection, and the server sees the client leave.
    val signal = TaskSignal()
    val seen = CountDownLatch(1)
    var cancelled = false
    val job = launch(Dispatchers.Default) {
      try {
        readChunks(base, "endless", signal) { seen.countDown() }
      } catch (e: CancellationException) {
        cancelled = true
        throw e
      }
    }
    check("an endless body starts", seen.await(3, TimeUnit.SECONDS), true)
    job.cancel()
    job.join()
    check("the cancelled call is cancelled", cancelled, true)
    check("the server sees the client leave", disconnected.await(3, TimeUnit.SECONDS), true)
  }

  // 6. `authorizing` and `whenUnauthorized` (format-app's HttpAuth.bloom, the TypeScript test's program): a server that only accepts
  // `Bearer fresh`. The authorizer is asked on every request (over the static header), a 401 asks the hook once and sends the request
  // again, a refused refresh or a second 401 is the result.
  class Seen(val url: String, val auth: String?, val app: String?, val body: String)
  val seen = java.util.Collections.synchronizedList(mutableListOf<Seen>())
  val authServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
  // Threads of its own: the requests of a burst are in flight together (the default executor answers one at a time).
  authServer.executor = java.util.concurrent.Executors.newCachedThreadPool()
  authServer.createContext("/") { exchange ->
    val auth = exchange.requestHeaders.getFirst("Authorization")
    val body = exchange.requestBody.readBytes().toString(Charsets.UTF_8)
    val url = exchange.requestURI.path
    seen.add(Seen(url, auth, exchange.requestHeaders.getFirst("X-App"), body))
    // /slow401 answers its 401 late: after a refresh begun by a faster request has finished.
    if (url == "/slow401" && auth != "Bearer fresh") Thread.sleep(300)
    val (status, reply) = when {
      url == "/plain" -> 200 to "auth=$auth"
      url == "/always401" || auth != "Bearer fresh" -> 401 to """{"error":"expired"}"""
      url == "/stream" -> 200 to "one\ntwo"
      url == "/p" -> 200 to """{"ok":"POST"}"""
      else -> 200 to "ok ${exchange.requestMethod}"
    }
    val bytes = reply.toByteArray()
    exchange.sendResponseHeaders(status, bytes.size.toLong())
    exchange.responseBody.use { it.write(bytes) }
  }
  authServer.start()
  val authBase = "http://127.0.0.1:${authServer.address.port}/"
  runBlocking {
    var session = AuthSession("fresh", "fresh", true)
    check("an authorized request", authGet(authBase, session, "a"), "200 ok GET")
    check("the authorizer's value replaces the static header", seen.last().auth, "Bearer fresh")
    check("the other headers go along", seen.last().app, "mention")
    check("the authorizer was told the verb", session.asked, listOf("GET"))
    session.token = "fresh"
    check("a rotated token reaches the next request", authGet(authBase, session, "b"), "200 ok GET")
    check("no 401, no refresh", session.refreshed, 0L)
    check("a client with no authorizer is unchanged", authPlain(authBase, "plain"), "auth=Bearer static")
    seen.clear()
    session = AuthSession("stale", "fresh", true)
    check("a 401 refreshes and retries", authGet(authBase, session, "a"), "200 ok GET")
    check("the hook ran once", session.refreshed, 1L)
    check("the retry carries the refreshed token", seen.map { it.auth }, listOf("Bearer stale", "Bearer fresh"))
    check("the next request needs no refresh", authGet(authBase, session, "a"), "200 ok GET")
    check("still one refresh", session.refreshed, 1L)
    seen.clear()
    session = AuthSession("stale", "fresh", true)
    check("a JSON body is sent again as it was", authPost(authBase, session, "p"), "200 POST")
    check("both attempts carry the body", seen.map { it.body }, listOf("""{"a":1}""", """{"a":1}"""))
    seen.clear()
    session = AuthSession("stale", "fresh", false)
    check("a refused refresh is the 401", authGet(authBase, session, "a"), """401 {"error":"expired"}""")
    check("and sends nothing again", seen.size, 1)
    seen.clear()
    session = AuthSession("stale", "fresh", true)
    check("a second 401 is the result", authGet(authBase, session, "always401"), """401 {"error":"expired"}""")
    check("the hook ran once", session.refreshed, 1L)
    check("the request went twice", seen.size, 2)
    session = AuthSession("stale", "fresh", true)
    check("a streamed GET refused with a 401 goes again", authStream(authBase, session, "stream"), "one\ntwo")
    check("its hook ran once", session.refreshed, 1L)
    session = AuthSession("", "fresh", false)
    seen.clear()
    check("none leaves the client's own header", authGet(authBase, session, "a"), """401 {"error":"expired"}""")
    check("the static Authorization went", seen.first().auth, "Bearer static")
    // 7. One refresh at a time: requests that get a 401 together run the hook once, and each sends again once.
    fun many(n: Int, answer: String) = List(n) { answer }
    seen.clear()
    session = AuthSession("stale", "fresh", true)
    session.delay = 150L
    check("a burst of 8 refreshes once and each succeeds", authBurst(authBase, session, many(8, "a")), many(8, "200 ok GET"))
    check("the hook ran once for the burst", session.refreshed, 1L)
    check("each request went twice: stale, then refreshed", listOf(seen.count { it.auth == "Bearer stale" }, seen.count { it.auth == "Bearer fresh" }), listOf(8, 8))
    seen.clear()
    session = AuthSession("stale", "fresh", false)
    session.delay = 150L
    check("a shared refresh that answers false is every request's 401", authBurst(authBase, session, many(6, "a")), many(6, "401 {\"error\":\"expired\"}"))
    check("with one hook run and no resend", listOf(session.refreshed, seen.size.toLong()), listOf(1L, 6L))
    seen.clear()
    session = AuthSession("stale", "fresh", true)
    session.delay = 100L
    check("a second 401 of each retried request is returned as it is", authBurst(authBase, session, many(5, "always401")), many(5, "401 {\"error\":\"expired\"}"))
    check("with one refresh and one resend each", listOf(session.refreshed, seen.size.toLong()), listOf(1L, 10L))
    session = AuthSession("stale", "fresh", true)
    session.delay = 30L
    check("a 401 after a refresh its request preceded needs no refresh", authBurst(authBase, session, listOf("a", "slow401")), listOf("200 ok GET", "200 ok GET"))
    check("the hook ran once", session.refreshed, 1L)
    session = AuthSession("stale", "fresh", false)
    authGet(authBase, session, "a"); authGet(authBase, session, "a")
    check("a later 401 starts another refresh when the last one failed", session.refreshed, 2L)
    check("a client is equal to its copy that keeps its authorization, not to another's", authEquality(authBase, session), listOf(true, false, false, true))
  }
  authServer.stop(0)
  server.stop(0)
  println("http-stream (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
