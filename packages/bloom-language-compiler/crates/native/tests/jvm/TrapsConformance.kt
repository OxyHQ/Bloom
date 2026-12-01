// Traps on the Kotlin backend (tests/jvm/traps): `Int` overflow is Math.addExact's
// ArithmeticException, `&+` wraps, and a trap passes every `catch` and `try?` (bloomUncatchable)
// while a thrown error is caught (docs/bloom-ir.mdx, "Semantics").
import bloom.trapsjvm.traps.*

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("traps: $what is $got, expected $want")
  }
}

private inline fun <reified T : Throwable> traps(what: String, block: () -> Any?) {
  try {
    val v = block()
    failed++
    println("traps: $what gave $v, expected ${T::class.simpleName}")
  } catch (e: Throwable) {
    if (e !is T) {
      failed++
      println("traps: $what threw $e, expected ${T::class.simpleName}")
    }
  }
}

fun main() {
  check("sum", sum(2L, 3L), 5L)
  traps<ArithmeticException>("sum(max, 1)") { sum(Long.MAX_VALUE, 1L) }
  traps<ArithmeticException>("difference(min, 1)") { difference(Long.MIN_VALUE, 1L) }
  traps<ArithmeticException>("product(max, 2)") { product(Long.MAX_VALUE, 2L) }
  traps<ArithmeticException>("negated(min)") { negated(Long.MIN_VALUE) }
  traps<ArithmeticException>("doubled(max / 2 + 1)") { doubled(Long.MAX_VALUE / 2 + 1) }
  check("negated(5)", negated(5L), -5L)
  check("wrapped(max, 1)", wrapped(Long.MAX_VALUE, 1L), Long.MIN_VALUE)
  check("caughtThrow", caughtThrow(), "caught")
  check("optionalThrow", optionalThrow(), null)
  check("outOfRange in range", outOfRange(listOf(7L), 0L), "read")
  traps<IndexOutOfBoundsException>("outOfRange([7], 5)") { outOfRange(listOf(7L), 5L) }
  traps<IndexOutOfBoundsException>("optionalOutOfRange([7], 5)") { optionalOutOfRange(listOf(7L), 5L) }
  check("forced(0)", forced(0L), "caught")
  traps<NullPointerException>("forced(none)") { forced(null) }
  // `bloomNative` (an `extern native` call): a platform trap is a Bloom error (`BloomNativeError`),
  // which `bloomUncatchable` lets a `catch` see; another exception passes as it is.
  val native = runCatching { so.oxy.bloom.std.bloomNative<Long> { throw NullPointerException("in the object") } }.exceptionOrNull()
  check("bloomNative of an NPE", native?.javaClass?.simpleName, "BloomNativeError")
  check("its message", native?.message, "in the object")
  check("and a catch sees it", runCatching { so.oxy.bloom.std.bloomUncatchable(native!!); "seen" }.getOrNull(), "seen")
  val io = runCatching { so.oxy.bloom.std.bloomNative<Long> { throw java.io.IOException("offline") } }.exceptionOrNull()
  check("bloomNative of an IOException", io?.javaClass?.simpleName, "IOException")
  check("bloomNative's value", so.oxy.bloom.std.bloomNative { 41L + 1L }, 42L)
  // `bloomOnMain` (an `extern native` event): through `BloomMain.post`, in place off Android.
  var heard = 0L
  so.oxy.bloom.std.bloomOnMain<Long> { heard = it }(7L)
  check("bloomOnMain delivers", heard, 7L)
  val posted = mutableListOf<Runnable>()
  so.oxy.bloom.std.BloomMain.post = { posted.add(it) }
  so.oxy.bloom.std.bloomOnMain<Long> { heard = it }(9L)
  check("bloomOnMain waits for its poster", heard, 7L)
  posted.forEach { it.run() }
  check("then delivers", heard, 9L)
  so.oxy.bloom.std.BloomMain.post = { it.run() }
  println("traps (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
