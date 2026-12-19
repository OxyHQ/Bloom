// `stdlib/Bloom/Sound.bloom`'s externs for the kotlin-compose backend: a sound the app packs (its assets' `resources/`, by its name
// without the extension) or an address, played by a `MediaPlayer` with the audio attributes of what it is for, as the web plays an
// `<audio>` element (`runtime/web/src/sound-player.ts`).
//
// - `effect`: `USAGE_ASSISTANCE_SONIFICATION`, no audio focus: beside whatever plays, a call's `AudioStream` included (asking for the focus
//   would duck or interrupt the app's own call).
// - `callTone`: `USAGE_VOICE_COMMUNICATION_SIGNALLING`: it comes out where the call's voice does (the communication device the stream chose),
//   at the call's volume, and asks no focus of its own: the call holds it.
// - `ringtone`: `USAGE_NOTIFICATION_RINGTONE`, the audio focus for a while (`AUDIOFOCUS_GAIN_TRANSIENT`: the person's music and the app's
//   videos pause, and come back after), given back when it stops.
// - `speech`: `USAGE_MEDIA` with `CONTENT_TYPE_SPEECH` (a reply read aloud, a voice note: the media volume), the audio focus for a while
//   as a ringtone's, given back while it is paused and taken again as it resumes. Another sound that takes the focus for good (a video
//   unmuted, a call) ends it.
//
// `onEnded` is told once, on the main thread, however it ends: played to its end, stopped, a source that will not play (`soundFailed`).
package so.oxy.bloom.std

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper

private val soundMain = Handler(Looper.getMainLooper())

/** What the runtime keeps of one sound playing. */
internal class SoundRig(val use: String, val onEnded: () -> Unit) {
  var player: MediaPlayer? = null
  var focus: AudioFocusRequest? = null
  var ended = false
  /** It ended because its source would not play. */
  var failed = false
  /** Prepared: a pause before it is held by [paused] and a resume starts it. */
  var prepared = false
  /** Paused before or after it was prepared. */
  var paused = false
}

/** The uses that hold the audio focus while they sound. */
private fun holdsFocus(use: String) = use == "ringtone" || use == "speech"

private fun attributesOf(use: String): AudioAttributes = AudioAttributes.Builder()
  .setUsage(
    when (use) {
      "ringtone" -> AudioAttributes.USAGE_NOTIFICATION_RINGTONE
      "callTone" -> AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING
      "speech" -> AudioAttributes.USAGE_MEDIA
      else -> AudioAttributes.USAGE_ASSISTANCE_SONIFICATION
    },
  )
  .setContentType(if (use == "speech") AudioAttributes.CONTENT_TYPE_SPEECH else AudioAttributes.CONTENT_TYPE_SONIFICATION)
  .build()

/** The packed sound named [name] (`resources/<name>.<ext>` of the app's assets), or none. */
private fun packedSound(context: Context, name: String): String? {
  if (name.isEmpty() || name.contains('/') || name.contains(':')) return null
  val files = runCatching { context.assets.list("resources")?.toList() }.getOrNull().orEmpty()
  return files.firstOrNull { it.substringBeforeLast('.') == name || it == name }?.let { "resources/$it" }
}

private fun finish(rig: SoundRig) {
  if (rig.ended) return
  rig.ended = true
  rig.player?.let { player ->
    runCatching { player.stop() }
    runCatching { player.release() }
  }
  rig.player = null
  giveFocusBack(rig)
  rig.onEnded()
}

private fun fail(rig: SoundRig) {
  if (rig.ended) return
  rig.failed = true
  finish(rig)
}

private fun giveFocusBack(rig: SoundRig) {
  rig.focus?.let { request ->
    runCatching { (BloomPlatform.context.getSystemService(Context.AUDIO_SERVICE) as AudioManager).abandonAudioFocusRequest(request) }
  }
  rig.focus = null
}

/** A ringtone or speech takes the audio focus for a while; another sound that takes it for good ends this one. */
private fun takeFocus(rig: SoundRig, attributes: AudioAttributes) {
  if (!holdsFocus(rig.use) || rig.focus != null) return
  val audio = BloomPlatform.context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    .setAudioAttributes(attributes)
    .setOnAudioFocusChangeListener({ change ->
      // Another sound took it for good (a call answered elsewhere, a video unmuted): this one ends.
      if (change == AudioManager.AUDIOFOCUS_LOSS) finish(rig)
    }, soundMain)
    .build()
  rig.focus = request
  audio.requestAudioFocus(request)
}

/** Starts [source] from its beginning ([loops]: until it is stopped); [onEnded] once it ends. Main thread. */
internal fun soundPlay(source: String, use: String, loops: Boolean, onEnded: () -> Unit): Any {
  val rig = SoundRig(use, onEnded)
  val context = BloomPlatform.context.applicationContext
  val attributes = attributesOf(use)
  val player = MediaPlayer()
  rig.player = player
  val opened = runCatching {
    player.setAudioAttributes(attributes)
    val packed = packedSound(context, source)
    if (packed != null) {
      context.assets.openFd(packed).use { fd -> player.setDataSource(fd.fileDescriptor, fd.startOffset, fd.length) }
    } else {
      player.setDataSource(context, android.net.Uri.parse(source))
    }
    player.isLooping = loops
    player.setOnCompletionListener { soundMain.post { finish(rig) } }
    player.setOnErrorListener { _, _, _ ->
      soundMain.post { fail(rig) }
      true
    }
    player.setOnPreparedListener {
      if (rig.ended) return@setOnPreparedListener
      rig.prepared = true
      // Paused while it was being prepared: it waits for its resume.
      if (rig.paused) return@setOnPreparedListener
      takeFocus(rig, attributes)
      it.start()
    }
    player.prepareAsync()
  }
  if (opened.isFailure) soundMain.post { fail(rig) }
  return rig
}

/** Holds it where it is and gives back the focus it holds. Main thread. */
internal fun soundPause(sound: Any?) {
  val rig = sound as? SoundRig ?: return
  if (rig.ended || rig.paused) return
  rig.paused = true
  if (rig.prepared) runCatching { rig.player?.pause() }
  giveFocusBack(rig)
}

/** Goes on from where it was held, taking the focus again as it started. Main thread. */
internal fun soundResume(sound: Any?) {
  val rig = sound as? SoundRig ?: return
  if (rig.ended || !rig.paused) return
  rig.paused = false
  // Not prepared yet: the prepared listener starts it.
  if (!rig.prepared) return
  takeFocus(rig, attributesOf(rig.use))
  if (runCatching { rig.player?.start() }.isFailure) fail(rig)
}

/** Whether it ended because its source would not play. */
internal fun soundFailed(sound: Any?): Boolean = (sound as? SoundRig)?.failed ?: false

/** Stops it where it is and gives back what it holds; [SoundRig.onEnded] once. Safe to call more than once. */
internal fun soundStop(sound: Any?) {
  val rig = sound as? SoundRig ?: return
  if (Looper.myLooper() == Looper.getMainLooper()) finish(rig) else soundMain.post { finish(rig) }
}
