// Int's bit and overflow operators on the Kotlin backend (tests/jvm/int-bits, the TypeScript
// backend's format-app IntBits.bloom), against Long's own 64-bit results (test/int-bits.test.ts's
// cases, which the TypeScript backend checks through BigInt), and Swift's smart shifts.
import bloom.intbitsjvm.intbits.*
import so.oxy.bloom.std.bloomShl
import so.oxy.bloom.std.bloomShr

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("int bits: $what is $got, expected $want")
  }
}

fun main() {
  val argb = pack(255L, 18L, 52L, 86L)
  check("pack", argb, 0xff123456L)
  check("unpack", unpack(argb), listOf(255L, 18L, 52L, 86L))
  for ((a, b) in listOf(12L to 10L, -7L to 3L, (1L shl 40) + 5 to (1L shl 33) + 1, -(1L shl 45) to (1L shl 44) - 1)) {
    val o = ops(a, b)
    check("ops($a, $b)", o.take(9), listOf(a and b, a or b, a xor b, a.inv(), a shl 3, a shr 1, a + b, a - b, a * b))
  }
  val out = ops(12L, 10L)
  check("compound", out[9], ((((12L xor 10L) and 0xffffL) or 1L) shl 2) shr 1)
  check("1 << 40", out[10], 1L shl 40)
  check("-8 >> 1", out[11], -4L)
  var h = 0x811c9dc5L
  for (byte in "hello".map { it.code.toLong() }) h = ((h xor byte) * 16777619L) and 0xffffffffL
  check("fnv32", fnv32("hello".map { it.code.toLong() }), h)
  // Swift's smart shifts, by counts a literal does not give.
  check("1 << 64", bloomShl(1L, 64L), 0L)
  check("-1 >> 64", bloomShr(-1L, 64L), -1L)
  check("8 << -2", bloomShl(8L, -2L), 2L)
  check("8 >> -2", bloomShr(8L, -2L), 32L)
  check("-8 << -70", bloomShl(-8L, -70L), -1L)
  println("int bits (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
