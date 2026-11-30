// The TypeScript tests' own programs on the Kotlin backend (scripts/jvm-programs.sh copies
// test/packages/format-app/Sources/App/<Name>.bloom, and tests/jvm/behaviour's, into one package):
// each value is the one test/<name>.test.ts expects of the TypeScript backend.
import bloom.behaviourjvm.behaviour.*
import so.oxy.bloom.std.Tuple4
import so.oxy.bloom.std.Tuple5

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("behaviour: $what is $got, expected $want")
  }
}

fun main() {
  // observers.test.ts
  check("observedRun", observedRun(), Tuple4(10L, listOf("will 5", "did 1", "will 25", "did 5", "items 1"), 5L, 2L))
  // property-wrappers.test.ts
  check("wrappersRun", wrappersRun(), Tuple4(10L, 10L, 3L, 4L))
  // mutating.test.ts
  check("mutatingRun", mutatingRun(), Tuple4(0L, 2L, 7L, listOf("+2", "+5")))
  // setters.test.ts
  check("runSetters", runSetters(), listOf("a b", "Ada Lovelace!", "Lovelace!", "0", "7"))
  // subscripts.test.ts
  check("subscriptRun", subscriptRun(), Triple(7L, 0L, "x"))
  // associated-types.test.ts
  check("basketsRun", basketsRun(), Triple(10L, listOf("ab", "ab"), 0L))
  // collections.test.ts
  check(
    "collectionsRun",
    collectionsRun(listOf("ab", "ab", "word")),
    Tuple5(mapOf("seed" to 1L, "ab" to 2L, "word" to 1L), 1L, true, 2L, true),
  )
  // dictionaries.test.ts
  check("cells", cells(), Tuple4("b", 1L, true, 9L))
  check("doubles", doubles(), Triple(1L, 3L, true))
  check("shared", shared(), Pair(1L, 2L))
  check("tones", tones(20000L) > 0L, true)
  check("stringKeys", stringKeys(), Triple(2L, mapOf("b" to 2L), mapOf("a" to 2L, "c" to 1L)))
  // behaviour/Fallthrough.bloom (Swift's semantics; no TypeScript test runs it)
  check("fallChain 0", fallChain(0L), listOf("zero", "one", "two"))
  check("fallChain 1", fallChain(1L), listOf("one", "two"))
  check("fallChain 2", fallChain(2L), listOf("two"))
  check("fallChain 3", fallChain(3L), listOf("three", "other"))
  check("fallChain 9", fallChain(9L), listOf("other"))
  check("fallRun", fallRun(), listOf(111L, 11L, 1L))
  println("behaviour (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
