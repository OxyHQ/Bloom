// The app's one audio session on Android (`AudioSession.bloom`, ADR 0017): whether media plays with sound, one choice for the whole app,
// kept in the app's preferences, that every `Video` reads ([VideoPlayer]'s sound is `isMuted || BloomAudio.muted`). Unmuting any video
// unmutes them all, now and at the next launch.
//
// The phone on silent (its ringer mode; vibrate is not silence, so a saved sound survives it) plays media muted until the person
// unmutes ([locked]); the ringer back from silent brings the saved sound back. Where nothing was saved, media plays with sound (the
// original app's native default). The system's audio focus,
// headphones unplugged and one source at a time are the video pool's ([VideoPool]): a decoder takes focus only while its video sounds.
package so.oxy.bloom.ui

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.Build
import androidx.compose.runtime.mutableStateOf
import java.util.concurrent.CopyOnWriteArrayList
import so.oxy.bloom.std.BloomPlatform

object BloomAudio {
  private const val STORE = "bloom.audio"
  private const val KEY = "muted"

  /** The person's choice; null until they make one (sound). Compose state: a view or a video that reads [muted] draws again. */
  private val chosen = mutableStateOf<Boolean?>(null)

  /** The ringer is on silent and the person has not unmuted since. */
  private val silenced = mutableStateOf(false)
  private val listeners = CopyOnWriteArrayList<() -> Unit>()
  private var started = false

  private val context: Context? get() = runCatching { BloomPlatform.context }.getOrNull()

  /** Whether media plays without sound now: the person's choice, or a phone on silent. */
  val muted: Boolean
    get() {
      start()
      return (chosen.value ?: false) || silenced.value
    }

  /** The person chose sound but the phone's silent mode holds it back until they unmute. */
  val locked: Boolean
    get() {
      start()
      return chosen.value != true && silenced.value
    }

  /** Sound on or off for the whole app, kept for the next launch; sound turned on wins over the phone's silent mode until it changes. */
  fun setMuted(next: Boolean) {
    start()
    chosen.value = next
    if (!next) silenced.value = false
    context?.getSharedPreferences(STORE, Context.MODE_PRIVATE)?.edit()?.putBoolean(KEY, next)?.apply()
    changed()
    // Sound on with a video playing beside a kept one (the dock): the kept one yields, one source at a time.
    if (!next) VideoPool.soundOn()
  }

  /** A mute button pressed: the sound on when it is off (or held back by silent mode), off when it is on. */
  fun toggle() = setMuted(!muted)

  /**
   * The phone's volume keys while a video plays (Instagram's): up turns the app's sound on, down to nothing (or the mute key) turns it off.
   * Never consumed: the system changes the volume as always. The generated `MainActivity.dispatchKeyEvent` calls it.
   */
  fun volumeKey(event: android.view.KeyEvent) {
    if (event.action != android.view.KeyEvent.ACTION_DOWN || !VideoPool.playing()) return
    when (event.keyCode) {
      android.view.KeyEvent.KEYCODE_VOLUME_UP -> if (muted) setMuted(false)
      android.view.KeyEvent.KEYCODE_VOLUME_MUTE -> if (!muted) setMuted(true)
      android.view.KeyEvent.KEYCODE_VOLUME_DOWN -> {
        val audio = context?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
        val min = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) audio.getStreamMinVolume(AudioManager.STREAM_MUSIC) else 0
        if (!muted && audio.getStreamVolume(AudioManager.STREAM_MUSIC) <= min + 1) setMuted(true)
      }
    }
  }

  /** Calls [onChange] each time the session changes; returns the call that stops it. */
  fun observe(onChange: () -> Unit): () -> Unit {
    start()
    listeners.add(onChange)
    return { listeners.remove(onChange) }
  }

  private fun changed() {
    for (listener in listeners) listener()
  }

  private fun start() {
    if (started) return
    started = true
    val c = context ?: return
    val prefs = c.getSharedPreferences(STORE, Context.MODE_PRIVATE)
    if (prefs.contains(KEY)) chosen.value = prefs.getBoolean(KEY, false)
    val audio = c.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    silenced.value = audio.ringerMode == AudioManager.RINGER_MODE_SILENT
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        val quiet = audio.ringerMode == AudioManager.RINGER_MODE_SILENT
        if (quiet == silenced.value) return
        silenced.value = quiet
        changed()
      }
    }
    val filter = IntentFilter(AudioManager.RINGER_MODE_CHANGED_ACTION)
    runCatching {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        c.applicationContext.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
      } else {
        @Suppress("UnspecifiedRegisterReceiverFlag")
        c.applicationContext.registerReceiver(receiver, filter)
      }
    }
  }
}
