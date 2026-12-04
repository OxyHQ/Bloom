// `HTTPClient.stream` and `.streamLines` (stdlib/Bloom/HTTP.bloom) on the Kotlin backend, through the
// runtime's `HttpExterns.kt` over a real socket: the chunks reach the program while the server is still
// writing, a character split across two chunks is whole, lines are whole across chunks, a status outside
// 200–299 is an `HTTPError` with its body, and a cancelled call closes the connection.
import bloom.httpjvm.streams.failure
import bloom.httpjvm.streams.readChunks
import bloom.httpjvm.streams.readLines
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
  // The body of /slow: written in three flushes, the second splitting "é" (two bytes) across the flush.
  server.createContext("/slow") { exchange ->
    exchange.responseHeaders.add("content-type", "text/event-stream")
    exchange.sendResponseHeaders(200, 0)
    val out = exchange.responseBody
    val bytes = "data: café\n\ndata: two\n".toByteArray(Charsets.UTF_8)
    val cut = bytes.indexOf(0xC3.toByte()) + 1
    out.write(bytes, 0, cut); out.flush()
    Thread.sleep(300)
    out.write(bytes, cut, bytes.size - cut); out.flush()
    Thread.sleep(300)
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
  server.start()
  val base = "http://127.0.0.1:${server.address.port}/"
  runBlocking {
    // 1. The first chunk is in the program's hands before the server has finished writing.
    val arrivals = mutableListOf<Pair<Long, String>>()
    val started = System.nanoTime()
    val status = readChunks(base, "slow", null) { arrivals.add((System.nanoTime() - started) / 1_000_000 to it) }
    check("a streamed status", status, 200L)
    check("the chunks joined are the body, the split character whole", arrivals.joinToString("") { it.second }, "data: café\n\ndata: two\ndata: three")
    check("a chunk is never a half character", arrivals.all { !it.second.contains('�') }, true)
    check("the first chunk arrives while the server is still writing", arrivals.first().first < 250, true)
    check("the body arrives in more than one piece", arrivals.size >= 2, true)
    // 2. Lines are whole across chunks (\r\n and \n), and an unfinished last line comes at the end.
    val lines = mutableListOf<String>()
    check("a line-read status", readLines(base, "lines", null) { lines.add(it) }, 200L)
    check("lines across chunks", lines, listOf("a: 1", "b: 2", "", "c: 3"))
    // 3. A status outside 200-299 is an HTTPError with its body whole, and no chunk.
    check("an error status and body", failure(base, "missing"), "404 {\"error\":\"nope\"}")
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
  server.stop(0)
  println("http-stream (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
