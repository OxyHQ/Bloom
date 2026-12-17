// `stdlib/Bloom/AudioStream.bloom`'s externs for the kotlin-compose backend: the microphone and the speaker as live PCM16 streams, as the
// web's worklets do (`runtime/web/src/audio-stream.ts`, the contract this file keeps). Its buffers are `PcmStream.kt`'s, with no Android.
//
// - The microphone: `AudioRecord` from `VOICE_COMMUNICATION` (the platform's voice path), with the device's echo canceller, noise
//   suppressor and gain control attached when it has them, at the stream's rate (or the device's, resampled: [PcmFramer]), read on a
//   thread of its own at the audio priority. Each frame reaches `onFrame` on that thread.
// - The speaker: `AudioTrack` for voice (`USAGE_VOICE_COMMUNICATION`, speech), fed every 10 ms from the jitter buffer
//   ([PcmPlaybackQueue]) on a thread of its own. The echo canceller removes it from the microphone because both are the communication
//   path's.
// - The audio session (ADR 0017): while it runs, the app is in the communication mode and holds the system's audio focus for a while
//   (`AUDIOFOCUS_GAIN_TRANSIENT`: the person's music and the app's own videos pause, and come back after). A phone call or another
//   app's call takes the focus for a while: the stream is `interrupted` (its frames held back, the speaker silent, nothing lost) until
//   it comes back; a short sound ducks the speaker. The speaker is a headset or a Bluetooth device when one is connected, else the
//   loudspeaker or the earpiece (`route`, `audioStreamSetRoute` during the call), followed as devices come and go, and the program
//   hears where it comes out each time it changes (`onRoute`).
//
// The state, the levels and the playback's events reach the program on the main thread. `audioStreamStop` (the program, its task's
// signal) ends both threads, joins them and gives everything back: the focus, the mode, the route; a stop nobody asked for does the
// same and says why first (`onStopped`): `routeLost` (the microphone's reads die: unplugged, the audio server reset), `failed` (the
// speaker's writes fail), `interrupted` (a phone call answered over it takes the focus for good). The call's sound is muted at the
// jitter buffer's gain (0): what is queued plays on silently, so a barge-in still says what was heard.
package so.oxy.bloom.std

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.AudioEffect
import android.media.audiofx.AutomaticGainControl
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume

/** A burst plays anyway once nothing more has come for this long. */
private const val PREBUFFER_IDLE_MS = 100

/** The speaker is fed this much at a time. */
private const val WRITE_MS = 10

/** A short sound over the stream (a notification) leaves it at this share of its volume. */
private const val DUCKED = 0.3

/** The rates a device that will not record at the stream's own is tried at, resampled to it. */
private val FALLBACK_RATES = intArrayOf(48000, 16000, 44100)

/** What the runtime keeps of one stream. */
internal class AudioStreamRig(
  val sampleRate: Int,
  val frameSamples: Int,
  prebufferMs: Int,
  /** `speaker` or `earpiece`: where the sound comes out without a headset (`audioStreamSetRoute`). Main thread. */
  var route: String,
  val onFrame: (List<Long>) -> Unit,
  val onState: (String) -> Unit,
  val onLevels: (Double, Double) -> Unit,
  val onPlayback: (String, String) -> Unit,
  val onRoute: (String) -> Unit,
  val onStopped: (String) -> Unit = {},
) {
  /** Where the sound comes out now, as last told (`speaker`, `earpiece`, `headset`, `bluetooth`). */
  var output = ""
  /** `idle`, `starting`, `running`, `interrupted` or `stopped` (told once, last). Written on the main thread. */
  @Volatile var state = "idle"
  @Volatile var inputMuted = false
  /** The call's sound silenced (`audioStreamMuteOutput`). */
  @Volatile var outputMuted = false
  /** Ducked under a short sound. */
  @Volatile var ducked = false
  /** The system took the focus for a while (a phone call). */
  @Volatile var focusLost = false
  @Volatile var inputLevel = 0.0
  @Volatile var outputLevel = 0.0
  @Volatile var live = false

  val queue = PcmPlaybackQueue(sampleRate, prebufferMs, PREBUFFER_IDLE_MS) { SystemClock.elapsedRealtime() }

  var record: AudioRecord? = null
  var track: AudioTrack? = null
  val effects = ArrayList<AudioEffect>()
  var capture: Thread? = null
  var playback: Thread? = null
  var focus: AudioFocusRequest? = null
  var devices: AudioDeviceCallback? = null
  var savedMode = AudioManager.MODE_NORMAL
  var savedSpeaker = false
  var modeSet = false

  /** Guards the speaker's writes against a flush, so the samples written and the device's position agree. */
  val trackLock = Any()
  /** Samples written to the speaker since it was made. */
  var written = 0L
}

private val audioMain = Handler(Looper.getMainLooper())

/** Runs [work] on the main thread: now when already there. */
private fun onMain(work: () -> Unit) {
  if (Looper.myLooper() == Looper.getMainLooper()) work() else audioMain.post(work)
}

private fun audioManager(): AudioManager = BloomPlatform.context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

private fun tell(rig: AudioStreamRig, state: String) {
  if (rig.state == state || rig.state == "stopped") return
  rig.state = state
  rig.live = state == "running"
  if (state != "running") {
    rig.inputLevel = 0.0
    rig.outputLevel = 0.0
  }
  rig.onState(state)
}

/** The jitter buffer's gain: silent while the call's sound is muted, lower while ducked. */
private fun applyGain(rig: AudioStreamRig) {
  rig.queue.gain = when {
    rig.outputMuted -> 0.0
    rig.ducked -> DUCKED
    else -> 1.0
  }
}

/** Running or interrupted, as the focus says. Main thread. */
private fun settle(rig: AudioStreamRig) {
  if (rig.state != "running" && rig.state != "interrupted") return
  rig.queue.held = rig.focusLost
  tell(rig, if (rig.focusLost) "interrupted" else "running")
}

internal fun audioStreamOpen(
  sampleRate: Long,
  frameMs: Long,
  prebufferMs: Long,
  route: String,
  signal: TaskSignal?,
  onFrame: (List<Long>) -> Unit,
  onState: (String) -> Unit,
  onLevels: (Double, Double) -> Unit,
  onPlayback: (String, String) -> Unit,
  onRoute: (String) -> Unit,
  onStopped: (String) -> Unit,
): Any {
  val rate = sampleRate.toInt().coerceIn(8000, 48000)
  val rig = AudioStreamRig(
    rate,
    ((rate * frameMs) / 1000).toInt().coerceAtLeast(1),
    prebufferMs.toInt().coerceAtLeast(0),
    route,
    onFrame,
    onState,
    onLevels,
    onPlayback,
    onRoute,
    onStopped,
  )
  // The signal may fire on any thread: the stream stops on the main one.
  signal?.onAbort { onMain { audioStreamStop(rig) } }
  return rig
}

/** Opens a recorder at the stream's rate, or at the first rate the device takes (resampled by the framer). */
private fun openRecord(rig: AudioStreamRig): AudioRecord {
  for (rate in intArrayOf(rig.sampleRate) + FALLBACK_RATES.filter { it != rig.sampleRate }) {
    val min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    if (min <= 0) continue
    val frameBytes = rig.frameSamples * 2 * rate / rig.sampleRate
    val record = runCatching {
      @Suppress("MissingPermission")
      AudioRecord(
        MediaRecorder.AudioSource.VOICE_COMMUNICATION,
        rate,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
        maxOf(min, frameBytes * 4),
      )
    }.getOrNull() ?: continue
    if (record.state == AudioRecord.STATE_INITIALIZED) return record
    record.release()
  }
  throw IllegalStateException("the microphone could not be opened")
}

private fun attachEffects(rig: AudioStreamRig, session: Int) {
  if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(session)?.let { rig.effects.add(it) }
  if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(session)?.let { rig.effects.add(it) }
  if (AutomaticGainControl.isAvailable()) AutomaticGainControl.create(session)?.let { rig.effects.add(it) }
  for (effect in rig.effects) runCatching { effect.enabled = true }
}

private fun openTrack(rig: AudioStreamRig): AudioTrack {
  val min = AudioTrack.getMinBufferSize(rig.sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
  val track = AudioTrack.Builder()
    .setAudioAttributes(
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build(),
    )
    .setAudioFormat(
      AudioFormat.Builder()
        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .setSampleRate(rig.sampleRate)
        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
        .build(),
    )
    .setBufferSizeInBytes(maxOf(min, rig.sampleRate * 2 * WRITE_MS * 4 / 1000))
    .setTransferMode(AudioTrack.MODE_STREAM)
    .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
    .build()
  if (track.state != AudioTrack.STATE_INITIALIZED) {
    track.release()
    throw IllegalStateException("the speaker could not be opened")
  }
  return track
}

private val WIRED = setOf(
  AudioDeviceInfo.TYPE_WIRED_HEADSET,
  AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
  AudioDeviceInfo.TYPE_USB_HEADSET,
)

private val WIRELESS = setOf(
  AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
  AudioDeviceInfo.TYPE_HEARING_AID,
  26, // TYPE_BLE_HEADSET (API 31)
)

/** What the program is told of a device: `headset`, `bluetooth`, `earpiece` or `speaker`. */
private fun outputOf(type: Int): String = when (type) {
  in WIRED -> "headset"
  in WIRELESS -> "bluetooth"
  AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "earpiece"
  else -> "speaker"
}

/**
 * A headset or a Bluetooth device when one is connected, else the loudspeaker or the earpiece, as `route` says; the program hears where
 * the sound comes out each time it changes. Main thread.
 */
private fun applyRoute(rig: AudioStreamRig, audio: AudioManager) {
  if (rig.state == "stopped") return
  val output = if (Build.VERSION.SDK_INT >= 31) {
    val available = audio.availableCommunicationDevices
    val wanted = if (rig.route == "earpiece") AudioDeviceInfo.TYPE_BUILTIN_EARPIECE else AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
    val chosen = available.firstOrNull { it.type in WIRED || it.type in WIRELESS }
      ?: available.firstOrNull { it.type == wanted }
    if (chosen != null) runCatching { audio.setCommunicationDevice(chosen) } else audio.clearCommunicationDevice()
    outputOf(audio.communicationDevice?.type ?: chosen?.type ?: wanted)
  } else {
    val outputs = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
    val headset = outputs.firstOrNull { it.type in WIRED || it.type in WIRELESS }
    @Suppress("DEPRECATION")
    audio.isSpeakerphoneOn = rig.route != "earpiece" && headset == null
    when {
      headset != null -> outputOf(headset.type)
      rig.route == "earpiece" -> "earpiece"
      else -> "speaker"
    }
  }
  if (output == rig.output) return
  rig.output = output
  rig.onRoute(output)
}

/** The focus for a while, for voice: lost for a while (a call) interrupts the stream, a short sound ducks it. */
private fun takeFocus(rig: AudioStreamRig, audio: AudioManager) {
  val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    .setAudioAttributes(
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build(),
    )
    // Asked during a phone call, the focus comes once the call is over: the stream starts interrupted.
    .setAcceptsDelayedFocusGain(true)
    .setWillPauseWhenDucked(false)
    .setOnAudioFocusChangeListener({ change ->
      when (change) {
        AudioManager.AUDIOFOCUS_GAIN -> {
          rig.ducked = false
          applyGain(rig)
          rig.focusLost = false
        }
        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
          rig.ducked = true
          applyGain(rig)
        }
        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> rig.focusLost = true
        // Lost for good: a phone call answered over it ends the stream; another app's media the person started plays beside the
        // call, which goes on.
        AudioManager.AUDIOFOCUS_LOSS -> if (audio.mode == AudioManager.MODE_IN_CALL) {
          end(rig, "interrupted")
          return@setOnAudioFocusChangeListener
        }
      }
      settle(rig)
    }, audioMain)
    .build()
  rig.focus = request
  if (audio.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_DELAYED) rig.focusLost = true
}

private fun captureLoop(rig: AudioStreamRig, record: AudioRecord, deviceRate: Int) {
  Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
  val framer = PcmFramer(deviceRate, rig.sampleRate, rig.frameSamples) { frame ->
    val live = rig.live && !rig.inputMuted
    rig.inputLevel = if (live) Pcm16.level(frame) else 0.0
    if (live) rig.onFrame(Pcm16.toBytes(frame))
    val input = rig.inputLevel
    val output = rig.outputLevel
    audioMain.post { if (rig.state != "stopped") rig.onLevels(input, output) }
  }
  val buffer = ShortArray(maxOf(256, rig.frameSamples * deviceRate / rig.sampleRate / 2))
  while (rig.state != "stopped") {
    // A recorder released under a read that outlived the join: the thread ends.
    val read = runCatching { record.read(buffer, 0, buffer.size) }.getOrDefault(AudioRecord.ERROR_DEAD_OBJECT)
    if (read > 0) {
      framer.write(buffer, read)
    } else if (read < 0) {
      // The microphone went away (`ERROR_DEAD_OBJECT`): the stream is over, and says so.
      if (rig.state != "stopped") onMain { end(rig, "routeLost") }
      return
    }
  }
}

private fun playbackLoop(rig: AudioStreamRig, track: AudioTrack) {
  Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
  val buffer = ShortArray(rig.sampleRate * WRITE_MS / 1000)
  while (rig.state != "stopped") {
    val events = synchronized(rig.trackLock) {
      val events = rig.queue.read(buffer)
      val wrote = runCatching { track.write(buffer, 0, buffer.size, AudioTrack.WRITE_BLOCKING) }.getOrDefault(-1)
      if (wrote > 0) rig.written += wrote
      if (wrote < 0) {
        // The speaker failed (`ERROR_DEAD_OBJECT` once its device is gone, or another error): the stream is over, and says so.
        if (rig.state != "stopped") onMain { end(rig, if (wrote == AudioTrack.ERROR_DEAD_OBJECT) "routeLost" else "failed") }
        return
      }
      events
    }
    rig.outputLevel = if (rig.queue.playing == null) 0.0 else Pcm16.level(buffer)
    for (event in events) {
      audioMain.post {
        if (rig.state == "stopped") return@post
        when (event) {
          is PcmPlaybackQueue.Event.Started -> rig.onPlayback("started", event.itemId)
          PcmPlaybackQueue.Event.Idle -> rig.onPlayback("idle", "")
        }
      }
    }
    if (events.any { it == PcmPlaybackQueue.Event.Idle }) rig.outputLevel = 0.0
  }
}

internal suspend fun audioStreamStart(stream: Any?) {
  val rig = stream as AudioStreamRig
  if (rig.state != "idle") throw IllegalStateException("an audio stream starts once")
  val context = BloomPlatform.context
  if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
    audioStreamStop(rig)
    throw SecurityException("the microphone is not allowed")
  }
  tell(rig, "starting")
  val audio = audioManager()
  try {
    rig.savedMode = audio.mode
    @Suppress("DEPRECATION")
    rig.savedSpeaker = audio.isSpeakerphoneOn
    audio.mode = AudioManager.MODE_IN_COMMUNICATION
    rig.modeSet = true
    takeFocus(rig, audio)
    applyRoute(rig, audio)
    val callback = object : AudioDeviceCallback() {
      override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>) = applyRoute(rig, audio)

      override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>) = applyRoute(rig, audio)
    }
    audio.registerAudioDeviceCallback(callback, audioMain)
    rig.devices = callback
    withContext(Dispatchers.IO) {
      val record = openRecord(rig)
      rig.record = record
      attachEffects(rig, record.audioSessionId)
      val track = openTrack(rig)
      rig.track = track
      record.startRecording()
      if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
        throw IllegalStateException("the microphone is in use")
      }
      track.play()
    }
    val record = rig.record
    val track = rig.track
    if (rig.state == "stopped" || record == null || track == null) {
      release(rig)
      throw IllegalStateException("the audio stream was stopped while it started")
    }
    tell(rig, "running")
    settle(rig)
    rig.capture = Thread({ captureLoop(rig, record, record.sampleRate) }, "BloomAudioCapture").apply { start() }
    rig.playback = Thread({ playbackLoop(rig, track) }, "BloomAudioPlayback").apply { start() }
  } catch (error: Throwable) {
    audioStreamStop(rig)
    release(rig)
    throw error
  }
}

internal fun audioStreamPlay(stream: Any?, item: String, pcm: List<Long>) {
  val rig = stream as AudioStreamRig
  if (rig.state != "running" && rig.state != "interrupted") return
  rig.queue.offer(item, Pcm16.fromBytes(pcm))
}

/** Barge-in: the queue and the speaker's own buffer dropped at once; `[item, ms]` heard, or nothing. */
internal suspend fun audioStreamFlush(stream: Any?): List<String> {
  val rig = stream as AudioStreamRig
  val track = rig.track ?: return emptyList()
  if (rig.state == "stopped") return emptyList()
  val heard = withContext(Dispatchers.Default) {
    synchronized(rig.trackLock) {
      // What was written but is not out of the speaker yet was not heard.
      val head = track.playbackHeadPosition.toLong() and 0xFFFFFFFFL
      val unheard = (rig.written - head).coerceAtLeast(0)
      val answer = rig.queue.flush(unheard)
      runCatching {
        track.pause()
        track.flush()
        track.play()
      }
      rig.written = track.playbackHeadPosition.toLong() and 0xFFFFFFFFL
      answer
    }
  }
  rig.outputLevel = 0.0
  return if (heard == null) emptyList() else listOf(heard.itemId, heard.playedMs.toString())
}

/** The speaker or the earpiece without a headset, now when the stream runs (on the main thread). */
internal fun audioStreamSetRoute(stream: Any?, route: String) {
  val rig = stream as AudioStreamRig
  onMain {
    rig.route = route
    if (rig.modeSet) runCatching { applyRoute(rig, audioManager()) }
  }
}

internal fun audioStreamMuteInput(stream: Any?, muted: Boolean) {
  (stream as AudioStreamRig).inputMuted = muted
}

/** The call's sound silenced (`true`) or given back: the jitter buffer plays on at gain 0, so its level reads 0. */
internal fun audioStreamMuteOutput(stream: Any?, muted: Boolean) {
  val rig = stream as AudioStreamRig
  rig.outputMuted = muted
  applyGain(rig)
}

/** Ends both threads, joins them and gives everything back; `stopped`, told once and last. Safe to call more than once, from any thread. */
internal fun audioStreamStop(stream: Any?) {
  val rig = stream as? AudioStreamRig ?: return
  end(rig, "requested")
}

/** Ends the stream for [reason]: everything given back, then why, then `stopped`, each told once. */
private fun end(rig: AudioStreamRig, reason: String) {
  if (rig.state == "stopped") return
  val was = rig.state
  rig.state = "stopped"
  rig.live = false
  release(rig)
  onMain {
    if (was != "idle") rig.onLevels(0.0, 0.0)
    rig.onStopped(reason)
    rig.onState("stopped")
  }
}

/** Gives back what the stream holds (each thing once: a start the program stopped half way gives back what it opened after). */
private fun release(rig: AudioStreamRig) {
  rig.queue.held = true
  // A blocked read or write returns once its device stops.
  rig.record?.let { runCatching { it.stop() } }
  rig.track?.let {
    runCatching {
      it.pause()
      it.flush()
      it.stop()
    }
  }
  for (thread in listOfNotNull(rig.capture, rig.playback)) {
    if (thread !== Thread.currentThread()) runCatching { thread.join(1000) }
  }
  rig.capture = null
  rig.playback = null
  for (effect in rig.effects) runCatching { effect.release() }
  rig.effects.clear()
  rig.record?.let { runCatching { it.release() } }
  rig.track?.let { runCatching { it.release() } }
  rig.record = null
  rig.track = null
  rig.queue.flush()
  val audio = runCatching { audioManager() }.getOrNull()
  if (audio != null) {
    rig.devices?.let { runCatching { audio.unregisterAudioDeviceCallback(it) } }
    rig.focus?.let { runCatching { audio.abandonAudioFocusRequest(it) } }
    if (rig.modeSet) {
      if (Build.VERSION.SDK_INT >= 31) runCatching { audio.clearCommunicationDevice() }
      @Suppress("DEPRECATION")
      runCatching { audio.isSpeakerphoneOn = rig.savedSpeaker }
      runCatching { audio.mode = rig.savedMode }
    }
  }
  rig.devices = null
  rig.focus = null
  rig.modeSet = false
  rig.inputLevel = 0.0
  rig.outputLevel = 0.0
}
