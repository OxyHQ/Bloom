// Bloom's `Logger` (stdlib/Bloom/Logger.bloom) on the Kotlin backend, through the runtime's
// `LoggerExterns.kt`: what the TypeScript runtime's sink receives (stdlib-logger's test).
import bloom.loggerjvm.logs.logRun
import bloom.loggerjvm.logs.sinkRun
import so.oxy.bloom.std.bloomDevelopment
import so.oxy.bloom.std.bloomLogSink

fun main() {
  val lines = mutableListOf<String>()
  bloomLogSink = { level, subsystem, category, message -> lines.add("$level $subsystem:$category $message") }
  bloomDevelopment = false
  logRun()
  val release = listOf("info mention:feed loaded 3", "warning mention:feed slow", "error mention:feed failed", "info print: plain")
  var failed = 0
  if (lines != release) {
    failed++
    println("logger: a release build logs $lines, expected $release")
  }
  lines.clear()
  bloomDevelopment = true
  logRun()
  if (!lines.contains("debug mention:feed kept in development")) {
    failed++
    println("logger: a development build drops its debug line: $lines")
  }
  // `Logger.setSink`: the Bloom sink replaces the harness's, as the TypeScript test's does.
  val sunk = sinkRun()
  val expected = listOf("notice mention:auth signed in", "fault mention:auth impossible", "info print: plain")
  if (sunk != expected) {
    failed++
    println("logger: Logger.setSink's sink saw $sunk, expected $expected")
  }
  println("logger (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
