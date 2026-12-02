// Bloom's `Dialogs` (stdlib/Bloom/Dialogs.bloom) on the Kotlin backend, through the runtime's
// `DialogsExterns.kt` and the host's `DialogQueue` (what `DialogHost` draws): each call waits for
// its answer, requests stack newest last, and a cancelled caller's dialog closes.
import bloom.dialogsjvm.prompts.deletePost
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import so.oxy.bloom.std.DialogQueue
import so.oxy.bloom.std.DialogRequest
import so.oxy.bloom.std.bloomDialogs

fun main() = runBlocking {
  var failed = 0
  fun check(ok: Boolean, what: String) {
    if (!ok) {
      failed++
      println("dialogs: $what")
    }
  }
  // No host: confirm answers false, and the caller goes on.
  bloomDialogs = null
  check(withTimeout(5_000) { deletePost() } == false, "with no host, confirm must answer false")

  val queue = DialogQueue()
  bloomDialogs = queue
  suspend fun shown(count: Int): List<DialogRequest> = withTimeout(5_000) { queue.pending.first { it.size == count } }

  // Confirm, then the alert it leads to.
  val confirmed = async { deletePost() }
  val ask = shown(1).last()
  check(
    ask.confirm && ask.title == "Delete post?" && ask.message == "It can't be undone." &&
      ask.confirmLabel == "Delete" && ask.cancelLabel == null && ask.destructive,
    "the confirm request is the call's: ${ask.title} ${ask.message} ${ask.confirmLabel} ${ask.cancelLabel} ${ask.destructive}",
  )
  queue.answer(ask, true)
  check(queue.pending.value.none { it === ask }, "an answered dialog closes at once")
  val told = shown(1).last()
  check(!told.confirm && told.title == "Deleted" && told.message == null, "confirm leads to the alert: ${told.title}")
  queue.answer(told, false)
  check(withTimeout(5_000) { confirmed.await() } == true, "an alert closed any way returns, and confirm answered true")

  // Cancel: false, and no alert.
  val cancelled = async { deletePost() }
  queue.answer(shown(1).last(), false)
  check(withTimeout(5_000) { cancelled.await() } == false, "cancel answers false")
  check(queue.pending.value.isEmpty(), "no alert after a cancel: ${queue.pending.value.map { it.title }}")

  // Two at once: the newest is on top; answering it shows the older again.
  val older = async { deletePost() }
  val olderAsk = shown(1).last()
  val newer = async { deletePost() }
  val stack = shown(2)
  check(stack.first() === olderAsk && stack.last() !== olderAsk, "the newest request is last (on top)")
  queue.answer(stack.last(), false)
  check(withTimeout(5_000) { newer.await() } == false, "the newer call gets its own answer")
  check(queue.pending.value == listOf(olderAsk), "the older dialog shows again")
  queue.answer(olderAsk, false)
  queue.answer(olderAsk, true)
  check(withTimeout(5_000) { older.await() } == false, "a second answer does not change the first")

  // A cancelled caller closes its dialog.
  val abandoned = async(start = CoroutineStart.DEFAULT) { deletePost() }
  shown(1)
  abandoned.cancel()
  shown(0)
  check(abandoned.isCancelled, "the caller stays cancelled")

  // The host leaving answers every open dialog false.
  val left = async { deletePost() }
  shown(1)
  queue.dismissAll()
  check(withTimeout(5_000) { left.await() } == false, "dismissAll answers false")
  check(queue.pending.value.isEmpty(), "dismissAll closes every dialog")

  println("dialogs (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
