// `stdlib/Bloom/Audio.bloom`'s externs for the kotlin-compose backend: the microphone through `MediaRecorder`, AAC in an MPEG-4 file (m4a, mono,
// 64 kbit/s: speech) in the app's cache, and the voice's level polled from `maxAmplitude` about 25 times a second (dBFS over a -60 floor, 0 to 1).
// The permission is asked by `Audio.bloom` (`Permissions.request(.microphone)`) before `recorderStart`.
package so.oxy.bloom.std

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import androidx.core.content.ContextCompat
import java.io.File
import kotlin.math.log10
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/** What the runtime keeps of one recorder: the `MediaRecorder` running now, its file, when it began and the level poll. */
internal class AudioRig(val maxDurationMs: Long) {
  @Volatile var recorder: MediaRecorder? = null
  @Volatile var file: File? = null
  @Volatile var startedAt = 0L
  @Volatile var reachedLimit = false
  @Volatile var poll: Job? = null
}

private val audioScope = CoroutineScope(Dispatchers.Main.immediate)

internal fun recorderSession(maxDurationMs: Long): Any = AudioRig(maxDurationMs)

/** 0 to 1 from an amplitude (0 to 32767): dBFS over a -60 floor. */
internal fun levelOfAmplitude(amplitude: Int): Double {
  if (amplitude <= 0) return 0.0
  val dbfs = 20.0 * log10(amplitude / 32767.0)
  return ((dbfs + 60.0) / 60.0).coerceIn(0.0, 1.0)
}

private fun release(rig: AudioRig, deleteFile: Boolean) {
  rig.poll?.cancel()
  rig.poll = null
  rig.recorder?.let { runCatching { it.stop() }; runCatching { it.release() } }
  rig.recorder = null
  if (deleteFile) rig.file?.delete()
}

internal suspend fun recorderStart(session: Any?, onLevel: (Double) -> Unit) {
  val rig = session as AudioRig
  val context = BloomPlatform.context
  if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
    throw SecurityException("the microphone is not allowed")
  }
  release(rig, deleteFile = true)
  rig.reachedLimit = false
  val clips = File(context.cacheDir, "bloom-files").apply { mkdirs() }
  val file = File(clips, "REC_${System.currentTimeMillis()}.m4a")
  @Suppress("DEPRECATION")
  val recorder = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()
  try {
    recorder.setAudioSource(MediaRecorder.AudioSource.MIC)
    recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
    recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
    recorder.setAudioChannels(1)
    recorder.setAudioSamplingRate(44100)
    recorder.setAudioEncodingBitRate(64000)
    if (rig.maxDurationMs > 0) {
      recorder.setMaxDuration(rig.maxDurationMs.toInt())
      recorder.setOnInfoListener { source, event, _ ->
        if (event == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED && source === rig.recorder) {
          rig.reachedLimit = true
          rig.poll?.cancel()
        }
      }
    }
    recorder.setOutputFile(file.path)
    recorder.prepare()
    recorder.start()
  } catch (error: Throwable) {
    runCatching { recorder.release() }
    file.delete()
    throw error
  }
  rig.recorder = recorder
  rig.file = file
  rig.startedAt = System.currentTimeMillis()
  rig.poll = audioScope.launch {
    while (isActive) {
      delay(40)
      val amplitude = runCatching { recorder.maxAmplitude }.getOrDefault(0)
      onLevel(levelOfAmplitude(amplitude))
    }
  }
}

/** The clip: its URL, name, size, MIME type and duration in milliseconds. */
internal suspend fun recorderStop(session: Any?): List<String> {
  val rig = session as AudioRig
  val file = rig.file ?: throw IllegalStateException("not recording")
  val elapsed = System.currentTimeMillis() - rig.startedAt
  val duration = if (rig.maxDurationMs > 0) minOf(elapsed, rig.maxDurationMs) else elapsed
  rig.poll?.cancel()
  rig.poll = null
  val recorder = rig.recorder ?: throw IllegalStateException("not recording")
  rig.recorder = null
  try {
    if (!rig.reachedLimit) recorder.stop()
  } catch (error: RuntimeException) {
    // Stopped before it had any sound to keep.
    runCatching { recorder.release() }
    file.delete()
    rig.file = null
    throw error
  }
  recorder.release()
  rig.file = null
  return listOf(Uri.fromFile(file).toString(), file.name, file.length().toString(), "audio/mp4", duration.toString())
}

internal fun recorderCancel(session: Any?) {
  val rig = session as? AudioRig ?: return
  release(rig, deleteFile = true)
  rig.file = null
}
