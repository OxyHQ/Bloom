// `AudioStream`'s buffers on Kotlin, with no Android in them (`AudioStreamExterns.kt` drives them; tests/jvm/PcmStreamConformance.kt reads
// them on a plain JVM): PCM16 to and from the bytes a WebSocket carries, the microphone cut into frames at the stream's rate (resampled
// when the device records at another), the level a buffer reads at, and the speaker's jitter buffer. The same rules as the web's worklets
// (`runtime/web/src/audio-stream-worklet.js`): a burst waits for `prebufferMs` of it, or for nothing more to come for `idleMs`; a queue
// that runs dry says idle and waits again; a flush drops everything at once and says how much of the item playing was heard.
package so.oxy.bloom.std

import kotlin.math.log10
import kotlin.math.sqrt

internal object Pcm16 {
  /** Little-endian bytes (0 to 255, a WebSocket's binary message) to samples; an odd last byte is dropped. */
  fun fromBytes(bytes: List<Long>): ShortArray {
    val count = bytes.size / 2
    return ShortArray(count) { i -> ((bytes[2 * i].toInt() and 0xFF) or ((bytes[2 * i + 1].toInt() and 0xFF) shl 8)).toShort() }
  }

  /** Samples to little-endian bytes (0 to 255, as `WebSocket.sendBytes` takes them). */
  fun toBytes(samples: ShortArray, count: Int = samples.size): List<Long> {
    val out = ArrayList<Long>(count * 2)
    for (i in 0 until count) {
      val value = samples[i].toInt()
      out.add((value and 0xFF).toLong())
      out.add(((value shr 8) and 0xFF).toLong())
    }
    return out
  }

  /** 0 to 1 from an RMS of full scale (0 to 1): dBFS over a -60 floor, `AudioRecorder`'s scale. */
  fun levelOfRms(rms: Double): Double {
    if (!(rms > 0.0)) return 0.0
    return ((20.0 * log10(rms) + 60.0) / 60.0).coerceIn(0.0, 1.0)
  }

  /** The level of [count] samples of [samples] from [from]. */
  fun level(samples: ShortArray, from: Int = 0, count: Int = samples.size - from): Double {
    if (count <= 0) return 0.0
    var sum = 0.0
    for (i in from until from + count) {
      val s = samples[i] / 32768.0
      sum += s * s
    }
    return levelOfRms(sqrt(sum / count))
  }
}

/**
 * The microphone as frames of [frameSamples] samples at [streamRate], from buffers read at [deviceRate]: copied as they are when the two
 * rates are the same, resampled by linear interpolation across buffers otherwise. [onFrame] hears each frame as it fills (a fresh array).
 */
internal class PcmFramer(
  private val deviceRate: Int,
  private val streamRate: Int,
  private val frameSamples: Int,
  private val onFrame: (ShortArray) -> Unit,
) {
  private val step = deviceRate.toDouble() / streamRate
  private var frame = ShortArray(frameSamples)
  private var filled = 0
  private var at = 0.0
  private var previous: Short = 0

  private fun push(sample: Short) {
    frame[filled++] = sample
    if (filled == frameSamples) {
      val done = frame
      frame = ShortArray(frameSamples)
      filled = 0
      onFrame(done)
    }
  }

  /** The first [count] samples of [input], in the device's rate. */
  fun write(input: ShortArray, count: Int = input.size) {
    if (count <= 0) return
    if (deviceRate == streamRate) {
      for (i in 0 until count) push(input[i])
      return
    }
    while (at <= count - 1) {
      val i = at.toInt().let { if (at < 0) -1 else it }
      val f = at - i
      val a = if (i < 0) previous.toDouble() else input[i].toDouble()
      val b = if (i + 1 < count) input[i + 1].toDouble() else a
      push((a + (b - a) * f).toInt().coerceIn(-32768, 32767).toShort())
      at += step
    }
    at -= count
    previous = input[count - 1]
  }
}

/** How much of an item was heard. */
internal data class PcmHeard(val itemId: String, val playedMs: Long)

/**
 * The speaker's jitter buffer, in the stream's samples. [offer] queues a chunk of an item; [read] fills the device's buffer from it (silence
 * while it waits for a burst, and while [held]), counting what each item played; [flush] drops everything. Thread-safe: the program
 * offers and flushes on its thread while the speaker reads on its own. [clockMs] is the time a chunk arrived, for the idle rule.
 */
internal class PcmPlaybackQueue(
  private val streamRate: Int,
  prebufferMs: Int,
  idleMs: Int,
  private val clockMs: () -> Long,
) {
  /** What [read] saw happen, in order: an item started, or the queue ran dry. */
  sealed interface Event {
    data class Started(val itemId: String) : Event

    data object Idle : Event
  }

  private class Chunk(val itemId: String, val samples: ShortArray) {
    var at = 0
    val left: Int get() = samples.size - at
  }

  private val prebuffer = streamRate.toLong() * prebufferMs / 1000
  private val idle = idleMs.toLong()
  private val lock = Any()
  private val queue = ArrayDeque<Chunk>()
  private var queued = 0L
  private var buffering = true
  private var lastChunkAt = 0L
  private var item: String? = null
  private var played = 0L

  /** Silent without consuming (the stream is interrupted): nothing queued is lost. */
  @Volatile var held = false

  /** The samples played are multiplied by it (ducked under a short sound). */
  @Volatile var gain = 1.0

  /** The item playing now. */
  val playing: String? get() = synchronized(lock) { item }

  /** Samples queued and not yet played. */
  val pending: Long get() = synchronized(lock) { queued }

  fun offer(itemId: String, samples: ShortArray) {
    if (samples.isEmpty()) return
    synchronized(lock) {
      queue.addLast(Chunk(itemId, samples))
      queued += samples.size
      lastChunkAt = clockMs()
    }
  }

  /**
   * Fills [out] (all of it: silence where there is nothing to play) and returns what happened. The samples written are what the device
   * plays next, so an item's played count is ahead of the ear by the device's own buffer, which [flush]'s caller takes off.
   */
  fun read(out: ShortArray): List<Event> {
    val events = ArrayList<Event>(2)
    synchronized(lock) {
      if (held) {
        out.fill(0)
        return events
      }
      if (buffering) {
        val ready = queued >= prebuffer || (queued > 0 && clockMs() - lastChunkAt >= idle)
        if (!ready) {
          out.fill(0)
          return events
        }
        buffering = false
      }
      val g = gain
      for (k in out.indices) {
        val head = queue.firstOrNull()
        if (head == null) {
          out[k] = 0
          if (!buffering) {
            buffering = true
            events.add(Event.Idle)
          }
          continue
        }
        if (head.itemId != item) {
          item = head.itemId
          played = 0
          events.add(Event.Started(head.itemId))
        }
        val s = head.samples[head.at++]
        out[k] = if (g == 1.0) s else (s * g).toInt().coerceIn(-32768, 32767).toShort()
        played++
        queued--
        if (head.left == 0) queue.removeFirst()
      }
    }
    return events
  }

  /** Milliseconds of the item playing that were played, less [unheardSamples] still in the device's buffer. */
  fun heard(unheardSamples: Long = 0): PcmHeard? = synchronized(lock) {
    val id = item ?: return null
    PcmHeard(id, ((played - unheardSamples).coerceAtLeast(0) * 1000) / streamRate)
  }

  /** Drops everything queued and says how much of the item playing was heard ([unheardSamples] as [heard]). */
  fun flush(unheardSamples: Long = 0): PcmHeard? = synchronized(lock) {
    val answer = heard(unheardSamples)
    queue.clear()
    queued = 0
    buffering = true
    item = null
    played = 0
    answer
  }
}
