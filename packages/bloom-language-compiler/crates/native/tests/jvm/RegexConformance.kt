// `Regex` on the Kotlin backend (format-app's RegexSwift.bloom, with the standard library's Regex and
// its externs, RegexExterns.kt): the values test/regex-swift.test.ts holds the TypeScript backend to,
// which are JS's `RegExp`'s. And the JS readings the externs translate for `java.util.regex`.
import bloom.regexjvm.regexswift.*
import so.oxy.bloom.std.*

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("regex: $what is $got, expected $want")
  }
}

fun main() {
  // test/regex-swift.test.ts, value for value.
  check("validPattern(a+)", validPattern("a+"), "valid")
  check("validPattern(()", validPattern("("), "invalid")
  for ((s, want) in listOf("123" to true, "12a" to false, "" to false, "a12" to false)) check("isDigits($s)", isDigits(s), want)
  val text = "hi @ada and @grace"
  check("firstHandle", firstHandle(text), "ada")
  check("firstHandle(nobody)", firstHandle("nobody"), null)
  check("handles", handles(text), listOf("ada", "grace"))
  check("hasNumber(room 7)", hasNumber("room 7"), true)
  check("hasNumber(room)", hasNumber("room"), false)
  check("onlyAs(aaa)", onlyAs("aaa"), true)
  check("onlyAs(aab)", onlyAs("aab"), false)
  check("squeezed", squeezed("a  b \t c"), "a b c")
  check("fields", fields("a , b,c"), listOf("a", "b", "c"))
  check("optionalGroups(b)", optionalGroups("b"), listOf("b", null, "b", null))
  check("optionalGroups(a)", optionalGroups("a"), listOf("a", "a", null, null))

  // JS's readings, each as node's `RegExp` gives it.
  // `$` is the input's end (Java's also matches before a final newline).
  check("a$ on a\\n", "a\n".contains(Regex("a$", "")), false)
  check("^b with m", "a\nb".matches(Regex("^b", "m")).map { it.start }, listOf(2L))
  // `.` stops at JS's line terminators only (Java's also at U+0085).
  check(". on U+0085", "\u0085".contains(Regex("^.$", "")), true)
  // `\s` is Unicode's white space (Java's is ASCII).
  check("\\s on NBSP", "a b".replacing(Regex("\\s", ""), "_"), "a_b")
  check("[^] is any", "\n".contains(Regex("[^]", "")), true)
  check("[] is none", "a".contains(Regex("[]", "")), false)
  check("a literal {", "a{".contains(Regex("a{", "")), true)
  check("a quantifier", "aaa".wholeMatch(Regex("a{2,3}", "")) != null, true)
  check("[a&&b] is a set", "&".contains(Regex("[a&&b]", "")), true)
  // A match's start counts characters (grapheme clusters): "x" is character 3, code point 4 and
  // UTF-16 unit 5. Not "👍🏽": the host JVM (CI's JDK 17) clusters an emoji modifier only from
  // JDK 20 on, while Android's BreakIterator (ICU) always does.
  check("start after a mark and an emoji", "e\u0301👍 x".firstMatch(Regex("x", ""))?.start, 3L)
  // Replacement: groups, names, the match, `$$`.
  check("\$1", "ab".replacing(Regex("(a)(b)", ""), "\$2\$1"), "ba")
  check("\$<n>", "ab".replacing(Regex("(?<x>a)", ""), "[\$<x>]"), "[a]b")
  check("\$&", "ab".replacing(Regex("b", ""), "<\$&>"), "a<b>")
  check("\$\$", "ab".replacing(Regex("b", ""), "\$\$"), "a\$")
  check("\$9 with no group 9", "ab".replacing(Regex("b", ""), "\$9"), "a\$9")
  check("named", "@ada".firstMatch(Regex("@(?<handle>\\w+)", ""))?.named, mapOf("handle" to "ada"))
  // Split keeps captures; an empty input splits into one part unless the pattern matches empty.
  check("split with captures", Regex("(-)", "").split("a-b"), listOf("a", "-", "b"))
  check("split of empty", Regex(",", "").split(""), listOf(""))
  check("split of empty, empty match", Regex("", "").split(""), listOf<String>())
  check("split by empty", Regex("", "").split("ab"), listOf("a", "b"))
  check("i folds Unicode", "Ä".contains(Regex("ä", "i")), true)
  check("bad flags", regexErrorOf("a", "z"), true)
  println("regex (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}

private fun regexErrorOf(pattern: String, flags: String): Boolean =
  try {
    Regex__compile(pattern, flags)
    false
  } catch (error: BloomError) {
    true
  }
