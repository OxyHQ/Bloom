// Records on the Kotlin backend (tests/jvm/records): record shapes as data classes, a struct
// widened to a record shape, a spread over the same struct (copy) and over another (a new shape),
// and a record indexed by a union of its keys.
import bloom.recordsjvm.records.*

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("records: $what is $got, expected $want")
  }
}

fun main() {
  // extent({1, 2}) + extent(Labelled(3, 4)) + extent({5, 6}) + "t".count
  check("uses", uses(), 3L + 7L + 11L + 1L)
  val d = Draft(q = "a", cursor = "c")
  check("searched", searched(d, "b"), Draft(q = "b", cursor = null))
  check("cleared", cleared(d), "a")
  check("ended", ended(Page(items = listOf(1L), more = true)), Page(items = listOf(1L), more = false))
  check("tagged", tagged(d), "new")
  check("dot", dot("medium", tab = "notes"), "10 Notes")
  println("records (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
