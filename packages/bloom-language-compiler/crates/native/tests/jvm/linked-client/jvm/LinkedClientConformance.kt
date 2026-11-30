// ADR 0004's logic prototype on the JVM: the Kotlin the backend emitted from OxyLink/*.bloom
// (Conformance.bloom's steps included) against the mock server
// (bench/noreact/logic/server.mjs). harness.ts runs the same on the TypeScript backend.
import bloom.linkedclient.oxylink.*
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import so.oxy.bloom.std.*

fun main(args: Array<String>) = runBlocking {
  val base = args[0]
  for (line in conformance(base)) println(line)
  // The same five reads, started concurrently by the host (the backend runs `async let` in
  // sequence): does the emitted actor still share one refresh?
  val shared = LinkedClient(
    HTTPClient(URL__parse("$base/api/")!!),
    OxySession(HTTPClient(URL__parse("$base/auth/")!!), "revoked-2", System.currentTimeMillis() + 3_600_000.0, "refresh-1"),
    "es",
  )
  val pages = (1..5).map { async { feed(shared) } }.awaitAll()
  println("host-concurrent: ${pages.size} pages, refreshes ${shared.session.refreshCount()}")
  val text = java.net.URI("$base/fixture/page200").toURL().readText()
  val ms = decodeMedian(text, 50L, 5L)
  println("decode-200: median ${"%.3f".format(ms)} ms (Kotlin, JVM ${System.getProperty("java.version")})")
}
