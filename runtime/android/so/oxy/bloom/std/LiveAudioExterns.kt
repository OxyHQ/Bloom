// `stdlib/Bloom/LiveAudio.bloom`'s externs for the kotlin-compose backend: a live audio room on a LiveKit server through LiveKit's
// Android SDK (`io.livekit:livekit-android`, which the app's build declares only when it joins rooms), as the web's room does through
// livekit-client (`runtime/web/src/live-audio.ts`, the contract this file keeps).
//
// One room per `liveAudioOpen`: `LiveKit.create` and `connect(url, token)`, every remote participant's audio subscribed and played by the
// SDK (WebRTC's audio device), and the room's events as the program's closures on the main thread (the event loop): its state
// (`connecting`, `connected`, `reconnecting`, `disconnected`, the last once and last), who else is in it (their identities) and who is
// speaking now. The microphone is published only when the program asks (`liveAudioMicrophone`, after `LiveAudio.bloom` asked for its
// permission), so a listener never opens it.
package so.oxy.bloom.std

import io.livekit.android.LiveKit
import io.livekit.android.events.RoomEvent
import io.livekit.android.events.collect
import io.livekit.android.room.Room
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What the runtime keeps of one room. Its events and closures run on the main thread; the program may leave from another. */
internal class LiveAudioRig {
  @Volatile var room: Room? = null

  /** `connecting`, `connected`, `reconnecting` or `disconnected` (said once, last). */
  @Volatile var state: String = "connecting"

  /** The program left (or its task's signal ended): nothing more is told but `disconnected`. */
  @Volatile var left: Boolean = false

  /** The coroutine that connects and hears the room's events. */
  var job: Job? = null

  /** Ends the room for the program: `disconnected`, told once. */
  var end: () -> Unit = {}
}

// The main thread: the closures run where the program's other events do, and a `launch` runs after the call that made it returns, as the
// web's microtasks do (never `Main.immediate`).
private val liveAudioScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

private fun Throwable.liveAudioMessage(): String = message?.takeIf { it.isNotEmpty() } ?: javaClass.simpleName

internal fun liveAudioOpen(
  url: String,
  token: String,
  signal: TaskSignal?,
  onState: (String) -> Unit,
  onParticipants: (List<String>) -> Unit,
  onSpeakers: (List<String>) -> Unit,
  onError: (String) -> Unit,
): Any {
  val rig = LiveAudioRig()
  fun tell(state: String) {
    if (rig.state == "disconnected" || rig.state == state) return
    rig.state = state
    if (state == "disconnected") {
      rig.job?.cancel()
      rig.job = null
      rig.room?.let { room ->
        runCatching { room.disconnect() }
        runCatching { room.release() }
      }
      rig.room = null
    }
    onState(state)
  }
  rig.end = { tell("disconnected") }
  if (signal?.aborted == true) {
    rig.left = true
    liveAudioScope.launch { rig.end() }
    return rig
  }
  // The signal may fire on any thread: the room leaves on the main one.
  signal?.onAbort { liveAudioScope.launch { liveAudioLeave(rig) } }
  rig.job = liveAudioScope.launch {
    // Told after the call returns, never inside it: a program that draws what it is told would draw again mid-call.
    if (rig.left) return@launch
    onState("connecting")
    val room = try {
      LiveKit.create(BloomPlatform.context.applicationContext)
    } catch (error: Throwable) {
      onError(error.liveAudioMessage())
      tell("disconnected")
      return@launch
    }
    rig.room = room
    val people = {
      if (!rig.left) onParticipants(room.remoteParticipants.values.mapNotNull { it.identity?.value })
    }
    launch {
      room.events.collect { event ->
        when (event) {
          is RoomEvent.Connected -> if (!rig.left) {
            tell("connected")
            people()
          }
          is RoomEvent.Reconnecting -> if (!rig.left) tell("reconnecting")
          is RoomEvent.Reconnected -> if (!rig.left) tell("connected")
          is RoomEvent.Disconnected -> tell("disconnected")
          is RoomEvent.ParticipantConnected, is RoomEvent.ParticipantDisconnected -> people()
          is RoomEvent.ActiveSpeakersChanged ->
            if (!rig.left) onSpeakers(event.speakers.mapNotNull { it.identity?.value })
          else -> Unit
        }
      }
    }
    try {
      room.connect(url, token)
      // The SDK's `Connected` arrives as the connection opens; a room that connected without it is connected all the same.
      if (!rig.left && rig.state == "connecting") {
        tell("connected")
        people()
      }
    } catch (error: Throwable) {
      if (rig.left || error is kotlinx.coroutines.CancellationException) return@launch
      onError(error.liveAudioMessage())
      tell("disconnected")
    }
  }
  return rig
}

/**
 * Publishes the microphone (`on`) or stops it: `on` or `off` once done, `denied` when the system refused the microphone, `unavailable`
 * when the room is not connected or the device has none.
 */
internal suspend fun liveAudioMicrophone(room: Any?, on: Boolean): String = withContext(Dispatchers.Main) {
  val rig = room as? LiveAudioRig
  val live = rig?.room
  if (rig == null || live == null || rig.left || rig.state != "connected") return@withContext if (on) "unavailable" else "off"
  try {
    val done = live.localParticipant.setMicrophoneEnabled(on)
    when {
      !on -> "off"
      done -> "on"
      else -> "unavailable"
    }
  } catch (error: SecurityException) {
    "denied"
  } catch (error: kotlinx.coroutines.CancellationException) {
    throw error
  } catch (error: Throwable) {
    "unavailable"
  }
}

/** Leaves the room: its audio stops, the microphone closes, and `disconnected` is told once, after the call returns. */
internal fun liveAudioLeave(room: Any?) {
  val rig = room as? LiveAudioRig ?: return
  if (rig.left) return
  rig.left = true
  rig.room?.let { runCatching { it.disconnect() } }
  liveAudioScope.launch { rig.end() }
}

/** The room's state now. */
internal fun liveAudioState(room: Any?): String {
  val rig = room as? LiveAudioRig ?: return "disconnected"
  return if (rig.left) "disconnected" else rig.state
}
