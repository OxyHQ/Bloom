// `stdlib/Bloom/LiveAudio.bloom`'s externs for the kotlin-compose backend. Android has no LiveKit client linked yet: LiveKit's own
// Android SDK (`io.livekit:livekit-android`) is not among the dependencies an app's build is written with, so a room joined here reports
// that through `onError` and ends (`disconnected`, once and last, after the call returns), and the microphone is `unavailable`. The
// program's room screen therefore says it cannot connect rather than pretending to be in a room. Linking the SDK replaces this file:
// `Room` from `LiveKit.create(context)`, `room.connect(url, token)`, its `events` (`Connected`, `Reconnecting`, `Disconnected`,
// `ParticipantConnected`/`Disconnected`, `ActiveSpeakersChanged`) as these closures, and `localParticipant.setMicrophoneEnabled(on)`.
package so.oxy.bloom.std

import android.os.Handler
import android.os.Looper

/** What the runtime keeps of one room: `connecting`, `leaving` (the program left first) or `disconnected`. */
internal class LiveAudioRig {
  @Volatile var state: String = "connecting"
}

internal const val LIVE_AUDIO_UNLINKED = "Live audio is not available on Android yet: LiveKit's Android SDK is not linked"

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
  // Told after the call returns, as the web's room tells its states.
  Handler(Looper.getMainLooper()).post {
    val left = rig.state == "leaving" || signal?.aborted == true
    rig.state = "disconnected"
    if (!left) onError(LIVE_AUDIO_UNLINKED)
    onState("disconnected")
  }
  return rig
}

internal suspend fun liveAudioMicrophone(room: Any?, on: Boolean): String = if (on) "unavailable" else "off"

internal fun liveAudioLeave(room: Any?) {
  (room as? LiveAudioRig)?.let { if (it.state != "disconnected") it.state = "leaving" }
}

internal fun liveAudioState(room: Any?): String = if ((room as? LiveAudioRig)?.state == "connecting") "connecting" else "disconnected"
