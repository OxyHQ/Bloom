// An app's `extern native` module on the Kotlin backend (tests/jvm/native-module): the module's
// calls reach the app's `object Keychain : KeychainSpec`, an async one suspends, and a platform
// failure in the object (a `NullPointerException`) is a Bloom error a `catch` sees.
import bloom.nativejvm.probe.*
import kotlinx.coroutines.runBlocking

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("native module: $what is $got, expected $want")
  }
}

fun main() {
  check("roundTrip", roundTrip(), "1 a")
  check("a native NullPointerException, caught", missing(), "caught")
  check("an async member", runBlocking { fetchToken() }, "token:feed")
  println("native module (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
