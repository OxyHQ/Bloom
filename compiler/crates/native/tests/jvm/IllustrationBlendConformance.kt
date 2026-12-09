// The runtime's illustration colours (std/IllustrationBlend.kt) against the blend `Illustration.bloom`
// specifies (`hex * (1 - w) + role * w` per RGB channel, rounded): each expected value is that blend for the case.
import so.oxy.bloom.std.illustrationBlend
import so.oxy.bloom.std.illustrationRgb

private var failures = 0

private fun check(hex: String, role: Int?, strength: Long, expected: Int?) {
  val got = illustrationBlend(hex, role, strength)
  if (got != expected) {
    failures++
    println("FAIL $hex role=${role?.toString(16)} strength=$strength: got ${got?.toUInt()?.toString(16)}, expected ${expected?.toUInt()?.toString(16)}")
  }
}

fun main() {
  // No role: the hex itself, opaque.
  check("#6dbcef", null, 0, 0xff6dbcef.toInt())
  check("#6dbcef", null, 55, 0xff6dbcef.toInt())
  // Blended per channel, rounded; a tie (x.5) goes up.
  check("#6dbcef", 0x1d9bf0, 55, 0xff41aaf0.toInt())
  check("#aabbcc", 0xe0f7fa, 40, 0xffc0d3de.toInt())
  check("#000000", 0xffffff, 50, 0xff808080.toInt())
  check("#fff", 0x000000, 50, 0xff808080.toInt())
  check("#808080", 0x7f7f7f, 50, 0xff808080.toInt())
  check("#010203", 0x020304, 50, 0xff020304.toInt())
  // Strength 100 is the role's colour; 0 the hex.
  check("#123456", 0x654321, 100, 0xff654321.toInt())
  check("#123456", 0x654321, 0, 0xff123456.toInt())
  // A hex that does not parse draws nothing of its own.
  check("red", 0x654321, 50, null)
  check("#12345", null, 0, null)
  // An 8-digit hex drops its alpha, as parseRgb does.
  check("#123456ff", 0x654321, 0, 0xff123456.toInt())
  if (illustrationRgb("#ABCDEF") != 0xabcdef) { failures++; println("FAIL upper-case hex") }
  if (failures > 0) {
    println("illustration blend: $failures failed")
    kotlin.system.exitProcess(1)
  }
  println("illustration blend: all cases pass")
}
