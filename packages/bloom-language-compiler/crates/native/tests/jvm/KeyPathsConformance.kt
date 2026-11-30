// Swift's key paths on the Kotlin backend (tests/jvm/key-paths): reads, writes through a
// WritableKeyPath on a var copy, += through one, and a let's key path.
import bloom.keypathsjvm.keypaths.*

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("key paths: $what is $got, expected $want")
  }
}

fun main() {
  val p = Prefs()
  check("both", both(p), Prefs(hideLikes = true, hideReplies = true))
  check("p unchanged", p, Prefs())
  check("readWritable", readWritable(Prefs(hideLikes = true), so.oxy.bloom.std.WritableKeyPath("hideLikes", { it.hideLikes }, { o, v -> o.copy(hideLikes = v) })), true)
  val c = Counts(likes = 2, title = "a", id = "x")
  check("bumped", bumped(c, so.oxy.bloom.std.WritableKeyPath("likes", { it.likes }, { o, v -> o.copy(likes = v) })), Counts(likes = 3, title = "a!", id = "x"))
  check("identity", identity(c), "x")
  println("key paths (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
