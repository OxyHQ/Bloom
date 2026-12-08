// The host's side of `Dialogs.bloom` (`bloomDialogs`), without Compose: the requests a program
// awaits, in the order they were asked. The app's `DialogHost` (so.oxy.bloom.ui) installs one and
// draws its newest request; a JVM harness drives one directly (tests/jvm/DialogsConformance.kt).
package so.oxy.bloom.std

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update

/** One dialog a program is waiting on: a confirm (two buttons) or an alert (one). */
class DialogRequest internal constructor(
  val title: String,
  val message: String?,
  val confirm: Boolean,
  /** The confirm button's words; null for the locale's "Confirm" (a confirm's only). */
  val confirmLabel: String? = null,
  /** The cancel button's words; null for the locale's "Cancel" (a confirm's only). */
  val cancelLabel: String? = null,
  /** The confirm button in the destructive colour (a confirm's only). */
  val destructive: Boolean = false,
) {
  internal val answer = CompletableDeferred<Boolean>()
}

/**
 * The dialogs a program has asked for and not had answered. Each call suspends until [answer]
 * (or [dismissAll]) settles its request, and its request leaves the list when the call returns,
 * however it returns: a caller whose coroutine is cancelled closes its dialog. Requests stack:
 * the newest is the one shown, and the one under it shows again once it is answered.
 */
class DialogQueue : BloomDialogs {
  private val requests = MutableStateFlow<List<DialogRequest>>(emptyList())

  /** The open requests, oldest first: the last is the one to draw. */
  val pending: StateFlow<List<DialogRequest>> = requests

  override suspend fun confirm(
    title: String,
    message: String?,
    confirmLabel: String?,
    cancelLabel: String?,
    destructive: Boolean,
  ): Boolean = show(DialogRequest(title, message, confirm = true, confirmLabel, cancelLabel, destructive))

  override suspend fun alert(title: String, message: String?) {
    show(DialogRequest(title, message, confirm = false))
  }

  /**
   * Answers [request]: true only for a confirm's confirm button; cancel, a tap outside and back
   * answer false. An alert closes on either. A request already answered keeps its first answer.
   */
  fun answer(request: DialogRequest, confirmed: Boolean) {
    request.answer.complete(confirmed)
    // Closed in this frame, not when the caller next runs.
    requests.update { it - request }
  }

  /** Answers every open request false (the host is leaving): no caller waits on a dialog no one draws. */
  fun dismissAll() {
    for (request in requests.value) answer(request, false)
  }

  private suspend fun show(request: DialogRequest): Boolean {
    requests.update { it + request }
    try {
      return request.answer.await()
    } finally {
      requests.update { it - request }
    }
  }
}
