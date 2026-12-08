// CharacterKinds.kt's `isOne` against the regexes that defined it (the TypeScript runtime's
// classes), for every scalar alone and, for a sample, followed by marks or other scalars.
import so.oxy.bloom.std.isOne

private val reference = mapOf(
  "letter" to Regex("\\p{L}\\p{M}*"),
  "number" to Regex("\\p{N}\\p{M}*"),
  "whitespace" to Regex("[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]"),
  "uppercase" to Regex("\\p{Lu}\\p{M}*"),
  "lowercase" to Regex("\\p{Ll}\\p{M}*"),
  "punctuation" to Regex("\\p{P}"),
)

fun main() {
  // Nothing after it, a mark, two marks, an enclosing mark, a letter, a space.
  val tails = listOf("", "́", "́ः", "⃝", "x", " ")
  var checked = 0L
  val wrong = mutableListOf<String>()
  for (cp in 0..0x10FFFF) {
    if (cp in 0xD800..0xDFFF) continue
    val head = String(Character.toChars(cp))
    for (tail in tails) {
      if (tail.isNotEmpty() && cp % 7 != 0) continue
      val s = head + tail
      for ((kind, re) in reference) {
        checked++
        if (isOne(s, kind) != re.matches(s) && wrong.size < 20) {
          wrong += "$kind U+${cp.toString(16)} +${tail.length} tail: ${isOne(s, kind)}"
        }
      }
    }
  }
  for ((s, kind, want) in listOf(
    Triple("", "letter", false),
    Triple("é", "letter", true),
    Triple("ab", "letter", false),
    Triple(" ", "whitespace", true),
    Triple("  ", "whitespace", false),
    Triple("𝐀", "uppercase", true),
    Triple("a", "unknown", false),
  )) {
    checked++
    if (isOne(s, kind) != want) wrong += "$kind ${s.map { it.code.toString(16) }}: ${isOne(s, kind)}"
  }
  if (wrong.isNotEmpty()) {
    println("CharacterKinds: ${wrong.size} wrong of $checked:\n" + wrong.joinToString("\n"))
    kotlin.system.exitProcess(1)
  }
  println("CharacterKinds: $checked checks")
}
