// The runtime's `String.onlyEmojiCount` (EmojiOnly.kt, no Android) against the corpus every platform reads
// (compiler/conformance/emoji-only/cases.txt): how many emoji a text is when it is nothing else.
import so.oxy.bloom.std.emojiOnlyCount

fun main(args: Array<String>) {
  val lines = java.io.File(args[0]).readLines().filter { it.isNotBlank() && !it.startsWith("#") }
  var failures = 0
  for (line in lines) {
    val parts = line.split("|").map { it.trim() }
    val text = buildString {
      for (hex in parts[2].split(Regex("\\s+")).filter { it.isNotEmpty() }) appendCodePoint(hex.toInt(16))
    }
    val got = emojiOnlyCount(text, parts[0].toLong())
    if (got != parts[1].toLong()) {
      failures++
      println("FAIL ${parts[3]}: got $got, want ${parts[1]}")
    }
  }
  if (failures > 0 || lines.size < 80) {
    println("emoji-only: $failures failure(s) of ${lines.size}")
    kotlin.system.exitProcess(1)
  }
  println("emoji-only: all ${lines.size} cases pass")
}
