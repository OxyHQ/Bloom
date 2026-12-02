// The app's one HTTP client (BloomHttp.kt) against a scripted server: the anonymous mode OxyCore's
// `AuthTransport` rides (oxy-core-bloom-8's contract, `Auth.bloom`): every status answered as it came,
// `Retry-After` read as core reads it, a redirect or a stall or a reset unreachable with exactly one
// request at the server, nothing of the signed-in client's (bearer, cookies, `X-Oxy-*`) on the wire,
// and a cancelled caller's cancellation propagating.
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import so.oxy.bloom.std.BloomHttp

private var failures = 0

private fun check(what: String, actual: Any?, expected: Any?) {
  if (actual != expected) {
    failures++
    println("FAIL $what: got $actual, expected $expected")
  }
}

/** A request as the server read it: its request line, headers (lower-cased names) and body. */
private class Seen(val line: String, val headers: Map<String, String>, val body: String)

/** What the server does with the next request: answer these bytes, stall, or reset the connection. */
private sealed interface Script {
  class Answer(val raw: String) : Script
  data object Stall : Script
  data object Reset : Script
}

private class Server {
  private val socket = ServerSocket(0, 50, InetAddress.getLoopbackAddress())
  val seen = CopyOnWriteArrayList<Seen>()
  val connections = AtomicInteger()
  @Volatile var script: Script = Script.Answer(answer(200, ""))
  private val open = CopyOnWriteArrayList<Socket>()

  val base get() = "http://127.0.0.1:${socket.localPort}"

  init {
    thread(isDaemon = true) {
      while (!socket.isClosed) {
        val client = try { socket.accept() } catch (e: Exception) { break }
        connections.incrementAndGet()
        open.add(client)
        thread(isDaemon = true) { serve(client) }
      }
    }
  }

  private fun serve(client: Socket) {
    try {
      val input = client.getInputStream()
      val head = StringBuilder()
      while (!head.endsWith("\r\n\r\n")) {
        val b = input.read()
        if (b < 0) return
        head.append(b.toChar())
      }
      val lines = head.toString().trimEnd().split("\r\n")
      val headers = lines.drop(1).associate { it.substringBefore(":").lowercase() to it.substringAfter(":").trim() }
      val length = headers["content-length"]?.toInt() ?: 0
      val body = ByteArray(length).also { var n = 0; while (n < length) n += input.read(it, n, length - n) }
      seen.add(Seen(lines[0], headers, String(body)))
      when (val s = script) {
        is Script.Answer -> { client.getOutputStream().write(s.raw.toByteArray()); client.getOutputStream().flush(); client.close() }
        Script.Stall -> Unit
        Script.Reset -> { client.setSoLinger(true, 0); client.close() }
      }
    } catch (e: Exception) {
      // The client went away (a deadline or a cancel): nothing to answer.
    }
  }

  fun reset(next: Script) { seen.clear(); connections.set(0); script = next }

  fun close() { socket.close(); open.forEach { runCatching { it.close() } } }
}

private fun answer(status: Int, body: String, vararg headers: String): String {
  val extra = headers.joinToString("") { "$it\r\n" }
  return "HTTP/1.1 $status X\r\n${extra}Content-Length: ${body.toByteArray().size}\r\nConnection: close\r\n\r\n$body"
}

private val httpDate = DateTimeFormatter.RFC_1123_DATE_TIME

fun main() = runBlocking {
  val server = Server()
  // The app's client signed in: a bearer and an `X-Oxy-User-Id` interceptor, and a cookie jar.
  val jar = object : CookieJar {
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {}
    override fun loadForRequest(url: HttpUrl) = listOf(Cookie.Builder().name("sid").value("s").domain("127.0.0.1").build())
  }
  BloomHttp.shared = OkHttpClient.Builder()
    .addInterceptor { it.proceed(it.request().newBuilder().header("Authorization", "Bearer signed-in").header("X-Oxy-User-Id", "u1").build()) }
    .cookieJar(jar)
    .build()
  val url = { path: String -> server.base + path }

  // 0. The host's `intercept` (a bench's fixture) answers the data layer, never the anonymous mode.
  var asked = 0
  BloomHttp.intercept = { _, _, _ -> asked += 1; null }
  server.reset(Script.Answer(answer(200, "{}", "Content-Type: application/json")))
  check("intercept: anonymous answer", BloomHttp.sendAnonymous("POST", url("/auth/login"), "{}")?.status, 200)
  check("intercept: never asked by the anonymous mode", asked, 0)
  BloomHttp.intercept = null

  // 1. A 200 `{data}` and a bare object arrive as they came, JSON intact, no Retry-After.
  for (body in listOf("""{"data":{"step":"code","requestSecret":"r"}}""", """{"available":true}""")) {
    server.reset(Script.Answer(answer(200, body, "Content-Type: application/json; charset=utf-8")))
    val r = BloomHttp.sendAnonymous("POST", url("/auth/login"), """{"identifier":"a"}""")
    check("200 status", r?.status, 200)
    check("200 body", r?.body, body)
    check("200 isJson", r?.isJson, true)
    check("200 retryAfter", r?.retryAfterSeconds, null)
  }

  // 2. Retry-After on a 429: delta-seconds, a future HTTP-date, a past one, and 0.
  val now = System.currentTimeMillis()
  val ahead = ZonedDateTime.now(ZoneOffset.UTC).plusSeconds(90).format(httpDate)
  val past = ZonedDateTime.now(ZoneOffset.UTC).minusSeconds(90).format(httpDate)
  for ((header, expected) in listOf("30" to 30.0, "0" to null, past to null, "soon" to null, "  " to null)) {
    server.reset(Script.Answer(answer(429, """{"error":"rate"}""", "Content-Type: application/json", "Retry-After: $header")))
    val r = BloomHttp.sendAnonymous("POST", url("/auth/login"), "{}")
    check("429 status ($header)", r?.status, 429)
    check("429 Retry-After '$header'", r?.retryAfterSeconds, expected)
  }
  server.reset(Script.Answer(answer(429, "", "Retry-After: $ahead")))
  val ninety = BloomHttp.sendAnonymous("GET", url("/auth/check-username/a"), null)?.retryAfterSeconds
  check("429 Retry-After +90 s date in 88..91", ninety != null && ninety in 88.0..91.0, true)
  // An HTTP-date has whole seconds: the clock is set on one.
  val second = now - now % 1000
  val at = { ms: Long -> ZonedDateTime.ofInstant(java.time.Instant.ofEpochMilli(ms), ZoneOffset.UTC).format(httpDate) }
  check("parse: 90 s ahead", BloomHttp.retryAfterSeconds(at(second + 90_000), second), 90.0)
  check("parse: 200 ms ahead is 1", BloomHttp.retryAfterSeconds(at(second + 1_000), second + 800), 1.0)
  check("parse: 1.2 s ahead is 2", BloomHttp.retryAfterSeconds(at(second + 2_000), second + 800), 2.0)
  check("parse: now is none", BloomHttp.retryAfterSeconds(at(second), second), null)
  check("parse: absent", BloomHttp.retryAfterSeconds(null, now), null)
  check("parse: 12", BloomHttp.retryAfterSeconds(" 12 ", now), 12.0)

  // 3. HTML on a 400 and an empty 204: answered, no JSON.
  server.reset(Script.Answer(answer(400, "<html>bad</html>", "Content-Type: text/html")))
  val html = BloomHttp.sendAnonymous("POST", url("/auth/login"), "{}")
  check("400 html status", html?.status, 400)
  check("400 html isJson", html?.isJson, false)
  server.reset(Script.Answer(answer(204, "", "Content-Type: application/json")))
  val empty = BloomHttp.sendAnonymous("POST", url("/auth/logout"), null)
  check("204 status", empty?.status, 204)
  check("204 isJson", empty?.isJson, false)
  check("204 body", empty?.body, "")

  // 4. A redirect is unreachable, and not followed.
  server.reset(Script.Answer(answer(302, "", "Location: ${url("/elsewhere")}")))
  check("302 unreachable", BloomHttp.sendAnonymous("POST", url("/auth/login"), "{}"), null)
  check("302 one request", server.seen.size, 1)

  // 5. A stall past the deadline, and a reset after the request: unreachable, one request each.
  val quick = BloomHttp.anonymousOf(BloomHttp.shared, timeoutMs = 600)
  server.reset(Script.Stall)
  val t0 = System.nanoTime()
  check("stall unreachable", BloomHttp.sendAnonymous("POST", url("/auth/login"), "{}", quick), null)
  check("stall within the deadline", TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - t0) < 3_000, true)
  check("stall one request", server.seen.size, 1)
  server.reset(Script.Reset)
  check("reset unreachable", BloomHttp.sendAnonymous("POST", url("/auth/login"), "{}"), null)
  delay(300)
  check("reset one request (no silent retry)", server.seen.size, 1)
  check("reset one connection", server.connections.get(), 1)
  server.reset(Script.Answer(answer(200, "")))
  check("nothing listening unreachable", BloomHttp.sendAnonymous("GET", "http://127.0.0.1:1/x", null), null)

  // 6. Nothing of the signed-in client on the wire; JSON headers by method.
  server.reset(Script.Answer(answer(200, "{}", "Content-Type: application/json")))
  BloomHttp.sendAnonymous("POST", url("/auth/login"), """{"password":"p"}""")
  val post = server.seen.single()
  check("POST line", post.line, "POST /auth/login HTTP/1.1")
  check("POST no Authorization", post.headers["authorization"], null)
  check("POST no Cookie", post.headers["cookie"], null)
  check("POST no X-Oxy-*", post.headers.keys.filter { it.startsWith("x-oxy") }, emptyList<String>())
  check("POST Content-Type", post.headers["content-type"], "application/json; charset=utf-8")
  check("POST Accept", post.headers["accept"], "application/json")
  check("POST body", post.body, """{"password":"p"}""")
  server.reset(Script.Answer(answer(200, "{}", "Content-Type: application/json")))
  BloomHttp.sendAnonymous("GET", url("/auth/check-username/a%40b"), null)
  val get = server.seen.single()
  check("GET path kept encoded", get.line, "GET /auth/check-username/a%40b HTTP/1.1")
  check("GET no Content-Type", get.headers["content-type"], null)
  check("GET no body", get.headers["content-length"] ?: "0", "0")
  check("GET no Authorization", get.headers["authorization"], null)
  check("GET Accept", get.headers["accept"], "application/json")
  // The shared client itself still carries the reader's bearer (the interceptor is live).
  server.reset(Script.Answer(answer(200, "")))
  BloomHttp.await(BloomHttp.shared.newCall(okhttp3.Request.Builder().url(url("/me")).build())) { it.code }
  check("shared client carries its bearer", server.seen.single().headers["authorization"], "Bearer signed-in")

  // 7. A cancelled caller: the cancellation propagates (not unreachable), and the call is cancelled.
  server.reset(Script.Stall)
  val job = async { BloomHttp.sendAnonymous("POST", url("/auth/login"), "{}") }
  delay(300)
  job.cancel()
  val outcome = try { job.await(); "returned" } catch (e: CancellationException) { "cancelled" }
  check("cancel propagates", outcome, "cancelled")
  check("cancel one request", server.seen.size, 1)

  server.close()
  BloomHttp.shared.dispatcher.executorService.shutdown()
  BloomHttp.shared.connectionPool.evictAll()
  if (failures > 0) {
    println("http: $failures failure(s)")
    kotlin.system.exitProcess(1)
  }
  println("http: ok")
}
