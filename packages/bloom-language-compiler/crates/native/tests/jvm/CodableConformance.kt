// A Codable enum's `@unknownCase(other)` (format-app's UnknownCases.bloom) on the Kotlin backend,
// through the standard library's JSON compiled beside it: the TypeScript test's values
// (test/codable-unknown-case.test.ts).
import bloom.codablejvm.codable.PostKind
import bloom.codablejvm.codable.WirePost
import bloom.codablejvm.codable.decodeWirePost
import bloom.codablejvm.codable.encodeWirePost
import bloom.codablejvm.codable.isUnknownKind
import bloom.codablejvm.codable.kindOf
import so.oxy.bloom.std.BloomError
import so.oxy.bloom.std.DecodingError
import so.oxy.bloom.std.EncodingError
import so.oxy.bloom.std.bloomDevelopment
import so.oxy.bloom.std.bloomLogSink

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("codable: $what is $got, expected $want")
  }
}

/** The message of the `DecodingError` or `EncodingError` `run` throws. */
private fun thrown(run: () -> Unit): String =
  try {
    run()
    ""
  } catch (error: BloomError) {
    when (val value = error.value) {
      is DecodingError -> value.message
      is EncodingError -> value.message
      else -> "other: $value"
    }
  }

fun main() {
  val lines = mutableListOf<String>()
  bloomLogSink = { level, subsystem, category, message -> lines.add("$level $subsystem:$category $message") }
  bloomDevelopment = true
  val known = decodeWirePost("""{"id":"p1","kind":"quote_post","kinds":["post","reply"]}""")
  check("a listed kind", known.kind, PostKind.quote)
  check("a listed kind's unknown", isUnknownKind(known), false)
  val unknown = decodeWirePost("""{"id":"p2","kind":"story","kinds":["story","post","poll"]}""")
  check("an unlisted kind", unknown.kind, PostKind.other)
  check("unlisted kinds", unknown.kinds, listOf(PostKind.other, PostKind.post, PostKind.other))
  check("an unlisted kind's unknown", isUnknownKind(unknown), true)
  check("the unknown case's raw value", kindOf(unknown), "other")
  check(
    "the log, once per value",
    lines,
    listOf(
      "debug bloom:codable WirePost.kind: \"story\" is no case of PostKind, decoded as its unknown case",
      "debug bloom:codable WirePost.kinds: \"poll\" is no case of PostKind, decoded as its unknown case",
    ),
  )
  check(
    "no string",
    thrown { decodeWirePost("""{"id":"p3","kind":3,"kinds":[]}""") },
    "WirePost.kind: expected one of \"post\", \"reply\", \"quote\", \"other\", found a number",
  )
  check(
    "a listed kind encoded",
    encodeWirePost(WirePost("p4", PostKind.quote, listOf(PostKind.reply))),
    """{"id":"p4","kind":"quote_post","kinds":["reply"]}""",
  )
  check(
    "the unknown case encoded",
    thrown { encodeWirePost(WirePost("p5", PostKind.other, listOf())) },
    "PostKind: `.other` is the unknown case, with no value of its own to encode",
  )
  println("codable (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
