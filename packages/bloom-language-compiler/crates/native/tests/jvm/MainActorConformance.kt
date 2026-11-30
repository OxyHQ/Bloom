// `@MainActor` on the Kotlin backend (tests/jvm/main-actor, format-app's MainActorLane.bloom,
// which jvm-programs.sh copies in): a `@MainActor` class's state is confined to the main
// dispatcher, so the lines are the TypeScript test's (test/main-actor.test.ts). A JVM program has
// no main looper: the main actor here is one thread of its own.
import bloom.mainactorjvm.mainactor.*
import java.util.concurrent.Executors
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.runBlocking
import so.oxy.bloom.std.BloomMain

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("main actor: $what is $got, expected $want")
  }
}

fun main() {
  val main = Executors.newSingleThreadExecutor { work -> Thread(work, "bloom-main").apply { isDaemon = true } }
  BloomMain.dispatcher = main.asCoroutineDispatcher()
  runBlocking {
    check("mainActorBumps", mainActorBumps(), "bumped 200")
    check(
      "mainActorRefreshTrace",
      mainActorRefreshTrace(),
      listOf("before 2", "102 102 102", "count 102 refreshes 1"),
    )
  }
  main.shutdown()
  println("main actor (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
