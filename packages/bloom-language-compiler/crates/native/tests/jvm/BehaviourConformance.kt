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
  // catch-patterns.test.ts
  check("describe", listOf("42", "x", "", "stop").map { describe(it) }, listOf("42", "not a number: x", "empty", "stopped"))
  // comparables.test.ts
  check(
    "comparableRun",
    comparableRun(),
    Tuple4(listOf("1.2", "1.5", "2.0"), "2.0", listOf(true, false, true, true, true), listOf(Priority.low, Priority.medium, Priority.high)),
  )
  check("comparableGenericRun", comparableGenericRun(), Tuple4(3L, "c", "2.0", Priority.high))
  // lazy-vars.test.ts
  check("lazyRun", lazyRun(listOf(1L, 2L, 3L)), Tuple4(6L, 6L, 100L, 1L))
  // operators.test.ts
  check("operatorsWalk", operatorsWalk(listOf(Point(1.0, 2.0), Point(3.0, -1.0))), Triple(Point(4.0, 1.0), Point(-9.0, -2.0), true))
  // overloads.test.ts
  check("overloadedFree", overloadedFree(), listOf("3 items", "named x", "7/100", "7/10"))
  check("overloadedMembers", overloadedMembers(), listOf("20 C", "0!", "2 items", "007"))
  // protocol-extensions.test.ts
  check("runProtocolExtensions", runProtocolExtensions(), listOf("[a]", "#b", "A", "★ a", "B#b", "A[a]", "B#b"))
  // ranges.test.ts
  check("rangeFacts 2..<5", rangeFacts(halfOpen(2L, 5L)), listOf(2L, 5L, 3L, 0L, 2L, 4L))
  check("rangeFacts 3..<3", rangeFacts(halfOpen(3L, 3L)), listOf(3L, 3L, 0L, 1L, -1L, -1L))
  check("closedFacts 2...5", closedFacts(closed(2L, 5L)), listOf(4L, 0L, 2L, 5L))
  check("closedFacts 3...3", closedFacts(closed(3L, 3L)), listOf(1L, 0L, 3L, 3L))
  check("holds", listOf(1L, 2L, 4L, 5L).map { holds(halfOpen(2L, 5L), it) }, listOf(false, true, true, false))
  check("holdsClosed", holdsClosed(closed(2L, 5L), 5L), true)
  check("unit", listOf(-0.5, 0.0, 1.0, 1.5).map { unit(it) }, listOf(false, true, true, false))
  check("early", listOf("apple", "mango", "nut").map { early(it) }, listOf(true, true, false))
  check("walked", walked(closed(2L, 4L)), listOf(2L, 3L, 4L))
  check("squares", squares(halfOpen(1L, 4L)), listOf(1L, 4L, 9L))
  check("evens", evens(6L), listOf(0L, 2L, 4L, 6L))
  check("listed", listed(halfOpen(3L, 6L)), listOf(3L, 4L, 5L))
  check("indexed", indexed(listOf("a", "b", "c")), listOf(0L, 1L, 2L))
  check("pairs", pairs(3L), listOf("0=1", "1=2", "2=3"))
  val cutFrom = listOf(10L, 11L, 12L, 13L, 14L)
  check(
    "cut",
    cut(cutFrom, 2L),
    listOf(listOf(11L, 12L), listOf(11L, 12L), listOf(12L, 13L, 14L), listOf(10L, 11L), listOf(10L, 11L, 12L)),
  )
  check("cutBy", cutBy(cutFrom, halfOpen(1L, 4L)), listOf(11L, 12L, 13L))
  // slices.test.ts
  val five = listOf(1L, 2L, 3L, 4L, 5L)
  check("listPrefix", listOf(listPrefix(five, 2L), listPrefix(five, 9L)), listOf(listOf(1L, 2L), five))
  check("listSuffix", listOf(listSuffix(five, 2L), listSuffix(five, 9L), listSuffix(five, 0L)), listOf(listOf(4L, 5L), five, listOf()))
  check("listDropFirst", listOf(listDropFirst(five, 2L), listDropFirst(five, 9L), listDropFirst(five, -1L)), listOf(listOf(3L, 4L, 5L), listOf(), five))
  check("listDropLast", listOf(listDropLast(five, 2L), listDropLast(five, 9L), listDropLast(five, -1L)), listOf(listOf(1L, 2L, 3L), listOf(), five))
  check("listDropOne", listDropOne(five), listOf(listOf(2L, 3L, 4L, 5L), listOf(1L, 2L, 3L, 4L)))
  // static-vars.test.ts
  ticketReset()
  val tickets = ticketRun()
  check("ticketRun", listOf(tickets.first, tickets.second, tickets.fourth), listOf(1L, 2L, 2L))
  check("ticketRun snapshot", tickets.third, listOf("a"))
  check("ticketRun log", tickets.fifth, listOf("a", "b"))
  ticketReset()
  check("ticketRun again", ticketRun().first, 1L)
  // throwing-functions.test.ts
  check("strictNumbers", listOf(strictNumbers(listOf("1", "2")), strictNumbers(listOf("1", "x"))), listOf(listOf(1L, 2L), listOf(-1L)))
  check("appliedNumbers", listOf(appliedNumbers("4"), appliedNumbers("x")), listOf(listOf(4L, 5L, 40L), listOf(-1L)))
  // tuples.test.ts
  check("tupleBounds", tupleBounds(listOf(3L, 1L, 4L)), Pair(1L, 4L))
  check("tupleDictionary", tupleDictionary(mapOf("b" to 2L, "a" to 3L, "c" to 1L)), Triple(listOf("a", "b"), mapOf("a" to 3L, "b" to 2L), 4L))
  val spots = tupleSpots()
  check("tupleSpots", listOf(spots.first, spots.second, spots.third), listOf(2L, 1L, true))
  check("tupleSpots gone", spots.fourth?.let { listOf(it.x, it.y) }, listOf(2L, 3L))
  // number-conversions.test.ts
  check("truncatedWhole", listOf(3.7, -3.7, 0.2).map { truncatedWhole(it) }, listOf(3L, -3L, 0L))
  check("percentOf", percentOf(1L, 3L), 33L)
  check("halfOf", halfOf(5L), 2.5)
  check("parsedWhole", listOf("42", " 7 ", "x", "1.5").map { parsedWhole(it) }, listOf(42L, 7L, -1L, -1L))
  // behaviour/RawValueInClosure.bloom (`Kind(rawValue: $0)`: the lookup doesn't shadow `$0`)
  check("postKindOf reply", postKindOf("reply"), PostKind.reply)
  check("postKindOf x", postKindOf("x"), null)
  check("postKindOf nil", postKindOf(null), null)
  check("postKinds", postKinds(listOf("note", "x", "repost")), listOf(PostKind.note, PostKind.repost))
  check("postLevels", postLevels(listOf(2L, 5L, 1L)), listOf(PostLevel.high, PostLevel.low))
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
