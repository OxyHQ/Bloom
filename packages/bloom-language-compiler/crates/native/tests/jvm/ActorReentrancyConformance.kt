// Actors on the Kotlin backend (tests/jvm/actor-reentrancy, core19's ActorReentrancy.bloom of
// format-app, #1167): serialised and re-entrant at `await`, as Swift's are, so the traces are the
// TypeScript test's (test/actor-reentrancy.test.ts, ACTOR_REENTRANCY_TRACE and TOKEN_GATE_TRACE).
import bloom.actorreentrancyjvm.actorreentrancy.*
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("actor reentrancy: $what is $got, expected $want")
  }
}

fun main() {
  runBlocking {
    check(
      "actorReentrancyTrace",
      actorReentrancyTrace(),
      listOf("start 1", "start 2", "start 3", "end 1", "end 2", "end 3", "refreshed 1 2 3"),
    )
    check("tokenGateTrace", tokenGateTrace(), listOf("token token token", "refreshes 1 notes 1"))
    // TaskGroupCancel.bloom: the waiter cancelled with both tasks unfinished; `values()`'s catch
    // cancels the group, so both tasks stop.
    val group = pendingGroup()
    val waiter = launch(kotlinx.coroutines.Dispatchers.Default) { waitForAll(group) }
    kotlinx.coroutines.delay(50)
    waiter.cancel()
    waiter.join()
    check("cancelledTasks after the waiter's cancellation", cancelledTasks(group), 2L)
  }
  println("actor reentrancy (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
