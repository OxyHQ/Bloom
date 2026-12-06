// BloomGO's loader (runtime/android/so/oxy/bloom/go) against a local dev server in the shape
// `bloom run go` serves (crates/bloomc/src/bloomgo.rs): the manifest, modules named by their
// hash, ETags, a long poll, the session's token. The manifests are written the way the compiler's
// canonical writer does (keys sorted, no spaces). Run by scripts/bloomgo-loader-conformance.sh.
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.security.MessageDigest
import so.oxy.bloom.go.BloomGoDevice
import so.oxy.bloom.go.BloomGoError
import so.oxy.bloom.go.BloomGoLink
import so.oxy.bloom.go.BloomGoLoader

const val TOKEN = "0123456789abcdef0123456789abcdef"

fun sha(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

class Served(val name: String, val bytes: ByteArray)

fun manifest(
  modules: List<Served>,
  runtime: Int = 1,
  revision: Int = 1,
  entry: String = "Demo",
  pathOf: (Served) -> String = { "ir/${sha(it.bytes)}.blir" },
  sizeOf: (Served) -> Int = { it.bytes.size },
  kind: String = "dev",
): String {
  val entries = modules.joinToString(",") {
    "{\"encoding\":\"identity\",\"name\":\"${it.name}\",\"path\":\"${pathOf(it)}\",\"sha256\":\"${sha(it.bytes)}\",\"size\":${sizeOf(it)}}"
  }
  return "{\"entry\":{\"module\":\"$entry\",\"view\":\"App\"},\"format\":\"bloom-go\",\"modules\":[$entries]," +
    "\"project\":{\"name\":\"Demo\",\"version\":\"0.1.0\"},\"revision\":$revision," +
    "\"runtime\":{\"bloomgo\":$runtime,\"ir\":\"1.1\"},\"source\":{\"kind\":\"$kind\",\"session\":\"s1\"},\"version\":1}"
}

class Dev {
  @Volatile var manifest: ByteArray = ByteArray(0)
  val files = java.util.concurrent.ConcurrentHashMap<String, ByteArray>()
  @Volatile var revision = 1L
  @Volatile var error: String? = null
  @Volatile var token = TOKEN
  @Volatile var override: ((String) -> ByteArray?)? = null
  @Volatile var redirect = false
  val requests = java.util.concurrent.CopyOnWriteArrayList<String>()
  val lock = Object()
  val server: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
  val port get() = server.address.port

  init {
    server.executor = java.util.concurrent.Executors.newCachedThreadPool()
    server.createContext("/") { ex -> handle(ex) }
    server.start()
  }

  fun serve(modules: List<Served>, text: String) {
    for (m in modules) files[sha(m.bytes)] = m.bytes
    manifest = text.toByteArray()
  }

  fun reply(ex: HttpExchange, code: Int, body: ByteArray, headers: Map<String, String> = emptyMap()) {
    for ((k, v) in headers) ex.responseHeaders.add(k, v)
    if (body.isEmpty()) ex.sendResponseHeaders(code, -1) else ex.sendResponseHeaders(code, body.size.toLong())
    if (body.isNotEmpty()) ex.responseBody.write(body)
    ex.close()
  }

  fun handle(ex: HttpExchange) {
    val target = ex.requestURI.toString()
    requests.add(target)
    if (ex.requestHeaders.getFirst("Authorization") != "Bearer $token") return reply(ex, 401, "token".toByteArray())
    if (redirect) return reply(ex, 302, ByteArray(0), mapOf("Location" to "http://example.invalid/"))
    val path = ex.requestURI.path
    when {
      path == "/manifest.json" -> {
        val etag = "\"${sha(manifest).substring(0, 32)}\""
        if (ex.requestHeaders.getFirst("If-None-Match") == etag) return reply(ex, 304, ByteArray(0), mapOf("ETag" to etag))
        reply(ex, 200, manifest, mapOf("ETag" to etag))
      }
      path == "/poll" -> {
        val seen = (ex.requestURI.query ?: "").split('&').firstOrNull { it.startsWith("rev=") }?.substring(4)?.toLong() ?: 0
        val knowsError = (ex.requestURI.query ?: "").contains("error=1")
        val deadline = System.currentTimeMillis() + 3000
        synchronized(lock) {
          while (revision <= seen && (error != null) == knowsError && System.currentTimeMillis() < deadline) lock.wait(50)
        }
        val err = error
        val body = "{\"failing\":${err != null},\"revision\":$revision" + (if (err != null) ",\"error\":\"$err\"" else "") + "}"
        reply(ex, 200, body.toByteArray())
      }
      path.startsWith("/ir/") && path.endsWith(".blir") -> {
        val key = path.removePrefix("/ir/").removeSuffix(".blir")
        val bytes = override?.invoke(key) ?: files[key]
        if (bytes == null) reply(ex, 404, ByteArray(0)) else reply(ex, 200, bytes)
      }
      else -> reply(ex, 404, ByteArray(0))
    }
  }

  fun bump(newRevision: Long, newError: String? = null) {
    synchronized(lock) {
      revision = newRevision
      error = newError
      lock.notifyAll()
    }
  }

  fun link(): BloomGoLink = BloomGoLink("127.0.0.1", port, "s1", TOKEN)
  fun stop() = server.stop(0)
}

var failed = 0
var passed = 0

fun check(name: String, ok: Boolean, detail: () -> String = { "" }) {
  if (ok) passed++ else {
    failed++
    println("bloomgo-loader: FAIL $name ${detail()}")
  }
}

fun refuses(name: String, mention: String, block: () -> Unit) {
  try {
    block()
    check(name, false) { "did not refuse" }
  } catch (e: BloomGoError) {
    check(name, e.message!!.contains(mention)) { "said `${e.message}`, expected it to mention `$mention`" }
  }
}

fun main() {
  val demo = Served("Demo", "demo module bytes".toByteArray())
  val kit = Served("DemoKit", ByteArray(5000) { (it * 31).toByte() })

  // Links.
  val l = BloomGoLink.parse("bloomgo://192.168.1.20:8080/abc123_-#$TOKEN")
  check("link", l.host == "192.168.1.20" && l.port == 8080 && l.session == "abc123_-" && l.token == TOKEN)
  check("link base", l.baseUrl == "http://192.168.1.20:8080")
  val v6 = BloomGoLink.parse("  bloomgo://[::1]:9/s#$TOKEN  ")
  check("link ipv6", v6.host == "::1" && v6.baseUrl == "http://[::1]:9")
  for ((what, text) in listOf(
    "scheme" to "http://127.0.0.1:1/s#$TOKEN",
    "token" to "bloomgo://127.0.0.1:1/s",
    "short token" to "bloomgo://127.0.0.1:1/s#abc",
    "port" to "bloomgo://127.0.0.1:99999/s#$TOKEN",
    "no port" to "bloomgo://127.0.0.1/s#$TOKEN",
    "session" to "bloomgo://127.0.0.1:1/#$TOKEN",
    "host injection" to "bloomgo://evil.com/x@127.0.0.1:1/s#$TOKEN",
    "path in session" to "bloomgo://127.0.0.1:1/a/b#$TOKEN",
  )) refuses("bad link: $what", "") { BloomGoLink.parse(text) }

  val dev = Dev()
  try {
    val loader = BloomGoLoader(dev.link(), readTimeoutMs = 4000, pollTimeoutMs = 8000)
    val modules = listOf(demo, kit)
    dev.serve(modules, manifest(modules))

    // A good bundle loads and every module is exactly what was served.
    val bundle = loader.load()
    check("load project", bundle.manifest.project == "Demo" && bundle.manifest.entryView == "App")
    check("load modules", bundle.modules["Demo"]!!.contentEquals(demo.bytes) && bundle.modules["DemoKit"]!!.contentEquals(kit.bytes))
    check("load downloads", loader.downloads == 2) { "${loader.downloads}" }
    check("load kind", bundle.manifest.kind == "dev" && bundle.manifest.revision == 1L)

    // The same manifest is a 304: the bundle held comes back and nothing is downloaded.
    check("304 reuses the bundle", loader.load() === bundle)
    check("304 downloads nothing", loader.downloads == 2)

    // A save changes one module: only that one is downloaded.
    val demo2 = Served("Demo", "demo module bytes, edited".toByteArray())
    val modules2 = listOf(demo2, kit)
    dev.serve(modules2, manifest(modules2, revision = 2))
    val second = loader.load()
    check("save loads the new module", second.modules["Demo"]!!.contentEquals(demo2.bytes))
    check("save downloads only what changed", loader.downloads == 3) { "${loader.downloads}" }
    check("save revision", second.manifest.revision == 2L)

    // The token: without it nothing is served, and the message says what to do.
    val stranger = BloomGoLoader(BloomGoLink("127.0.0.1", dev.port, "s1", "ffffffffffffffffffffffffffffffff"))
    refuses("a wrong token", "token") { stranger.load() }

    // A module the server changes under the manifest is refused by its hash.
    dev.serve(modules2, manifest(modules2, revision = 3))
    dev.override = { key -> if (key == sha(demo2.bytes)) "demo module bytes, EDITED".toByteArray() else null }
    refuses("a tampered module", "hash") { BloomGoLoader(dev.link()).load() }
    dev.override = { key -> if (key == sha(demo2.bytes)) "short".toByteArray() else null }
    refuses("a module of another size", "bytes") { BloomGoLoader(dev.link()).load() }
    dev.override = { key -> if (key == sha(demo2.bytes)) ByteArray(100_000) else null }
    refuses("a module larger than its size", "more than") { BloomGoLoader(dev.link()).load() }
    dev.override = null

    // A manifest that lies or asks too much.
    dev.serve(modules2, manifest(modules2, runtime = 2))
    refuses("a newer runtime", "update BloomGO") { BloomGoLoader(dev.link()).load() }
    dev.serve(modules2, manifest(modules2, pathOf = { "ir/../../etc/passwd" }))
    refuses("a path that is not the hash", "path") { BloomGoLoader(dev.link()).load() }
    dev.serve(modules2, manifest(modules2, entry = "Nope"))
    refuses("an entry module that is not there", "entry module") { BloomGoLoader(dev.link()).load() }
    dev.serve(modules2, manifest(modules2, kind = "store"))
    refuses("an unknown source kind", "dev or preview") { BloomGoLoader(dev.link()).load() }
    dev.serve(modules2, manifest(modules2, sizeOf = { 999_999_999 }))
    refuses("a module over the limit", "the most is") { BloomGoLoader(dev.link()).load() }
    dev.serve(modules2, "{\"format\":\"bloom-patch\",\"version\":1}")
    refuses("another format", "not a bloom-go") { BloomGoLoader(dev.link()).load() }
    dev.serve(modules2, "{")
    refuses("not JSON", "JSON") { BloomGoLoader(dev.link()).load() }
    dev.serve(modules2, manifest(modules2).replace("\"size\":", "\"size\":1.5,\"x\":"))
    refuses("a number that is not an integer", "integer") { BloomGoLoader(dev.link()).load() }

    // A server that redirects is not followed.
    dev.serve(modules2, manifest(modules2))
    dev.redirect = true
    refuses("a redirect", "302") { BloomGoLoader(dev.link()).load() }
    dev.redirect = false

    // A module the server does not have.
    dev.files.clear()
    refuses("a missing module", "not there") { BloomGoLoader(dev.link()).load() }
    for (m in modules2) dev.files[sha(m.bytes)] = m.bytes

    // Every request carried the token and none asked for anything but the three kinds of path.
    check(
      "only the protocol's paths were asked for",
      dev.requests.all { it == "/manifest.json" || it.startsWith("/poll?") || Regex("^/ir/[0-9a-f]{64}\\.blir$").matches(it) },
    ) { dev.requests.filterNot { it == "/manifest.json" || it.startsWith("/poll?") || it.startsWith("/ir/") }.toString() }

    // The poll: ahead returns at once; behind waits for the save; a compile error comes through.
    dev.bump(5)
    check("poll returns when the server is ahead", loader.poll(2).revision == 5L)
    val started = System.currentTimeMillis()
    val saver = Thread { Thread.sleep(300); dev.bump(6) }
    saver.start()
    val waited = loader.poll(5)
    saver.join()
    check("poll waits for a save", waited.revision == 6L && System.currentTimeMillis() - started >= 250) { "${waited.revision}" }
    val breaker = Thread { Thread.sleep(300); dev.bump(6, "Feed.bloom:3: nope") }
    breaker.start()
    val broken = loader.poll(6)
    breaker.join()
    check("poll carries the compile error", broken.failing && broken.error == "Feed.bloom:3: nope") { "${broken.failing} ${broken.error}" }
    val fixer = Thread { Thread.sleep(300); dev.bump(6, null) }
    fixer.start()
    val fixed = loader.poll(6, failing = true)
    fixer.join()
    check("poll tells that the error is gone", !fixed.failing && fixed.error == null)

    // The poll says who is asking, form-encoded, when the loader was given a device; and only then.
    val named = BloomGoLoader(dev.link(), device = BloomGoDevice("Pixel 10 Pro", "android"))
    named.poll(2)
    check("a named poll carries the device and platform", dev.requests.last() == "/poll?rev=2&device=Pixel+10+Pro&platform=android") { dev.requests.last() }
    loader.poll(2)
    check("an unnamed poll carries neither", dev.requests.last() == "/poll?rev=2") { dev.requests.last() }
  } finally {
    dev.stop()
  }

  // A server that is not there.
  refuses("a server that is not there", "reach") { BloomGoLoader(BloomGoLink("127.0.0.1", 1, "s", TOKEN), connectTimeoutMs = 500).load() }

  println("bloomgo-loader (Kotlin, JVM): $passed passed, $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
