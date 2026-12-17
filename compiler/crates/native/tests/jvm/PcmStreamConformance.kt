// `AudioStream`'s buffers on Kotlin (runtime/android/so/oxy/bloom/std/PcmStream.kt), the rules the web's worklets keep
// (runtime/web/src/audio-stream-worklet.js): PCM16 bytes both ways, the microphone cut into frames at the stream's rate (resampled from
// the device's), the level, and the speaker's jitter buffer (prebuffer, the idle rule, items, a dry queue, a hold, a duck, a flush), with a
// loopback of a tone through the framer and the queue. Run by scripts/pcm-stream-conformance.sh.
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sin
import so.oxy.bloom.std.Pcm16
import so.oxy.bloom.std.PcmFramer
import so.oxy.bloom.std.PcmHeard
import so.oxy.bloom.std.PcmPlaybackQueue

var failed = 0
var cases = 0

fun check(what: String, got: Any?, want: Any?) {
  cases++
  if (got != want) {
    failed++
    println("pcm-stream-conformance: $what: got $got, want $want")
  }
}

fun tone(rate: Int, hz: Double, count: Int, amplitude: Double = 0.5, from: Int = 0): ShortArray =
  ShortArray(count) { i -> (sin(2 * PI * hz * (from + i) / rate) * amplitude * 32767).roundToInt().toShort() }

fun bytes() {
  val samples = shortArrayOf(0, 1, -1, 32767, -32768, 256)
  val wire = Pcm16.toBytes(samples)
  check("bytes are little-endian", wire.take(6), listOf(0L, 0L, 1L, 0L, 255L, 255L))
  check("bytes round-trip", Pcm16.fromBytes(wire).toList(), samples.toList())
  check("an odd last byte is dropped", Pcm16.fromBytes(listOf(1L, 0L, 7L)).toList(), listOf<Short>(1))
}

fun levels() {
  check("silence is 0", Pcm16.level(ShortArray(64)), 0.0)
  check("full scale is 1", (Pcm16.level(ShortArray(64) { 32767 }) * 1000).roundToInt(), 1000)
  // -30 dBFS is half way up the -60 floor.
  check("-30 dBFS is 0.5", (Pcm16.level(ShortArray(64) { (0.0316228 * 32768).toInt().toShort() }) * 100).roundToInt(), 50)
}

fun framing() {
  val frames = ArrayList<ShortArray>()
  // The device at the stream's rate: copied as it is, 960-sample frames (40 ms at 24 kHz) from reads of any size.
  val same = PcmFramer(24000, 24000, 960) { frames.add(it) }
  val input = tone(24000, 440.0, 2400)
  same.write(input.copyOfRange(0, 700))
  same.write(input.copyOfRange(700, 2400))
  check("frames at the stream's rate", frames.size, 2)
  check("frames are the samples as they came", frames[0].toList() + frames[1].toList(), input.take(1920))
  // A 48 kHz device: half as many samples, the tone kept.
  frames.clear()
  val down = PcmFramer(48000, 24000, 960) { frames.add(it) }
  val high = tone(48000, 440.0, 48000)
  var at = 0
  while (at < high.size) {
    val n = minOf(441, high.size - at)
    down.write(high.copyOfRange(at, at + n), n)
    at += n
  }
  check("48 kHz to 24 kHz: a second is 25 frames", frames.size, 25)
  val expected = tone(24000, 440.0, 24000)
  val got = frames.flatMap { it.toList() }
  val worst = got.indices.maxOf { abs(got[it] - expected[it]) }
  check("48 kHz to 24 kHz keeps the tone (within 1 %)", worst < 330, true)
  // A 16 kHz device: up to 24 kHz.
  frames.clear()
  val up = PcmFramer(16000, 24000, 480) { frames.add(it) }
  up.write(tone(16000, 300.0, 16000))
  // The last samples fall past the read's end: they wait for the next read.
  check("16 kHz to 24 kHz: a second is 50 frames of 20 ms, the last waiting for the next read", frames.size, 49)
  up.write(tone(16000, 300.0, 160, from = 16000))
  check("the next read completes it", frames.size, 50)
}

fun queue() {
  var now = 0L
  // 24 kHz, an 80 ms prebuffer (1920 samples), 100 ms of quiet plays a short burst anyway.
  val q = PcmPlaybackQueue(24000, 80, 100) { now }
  val out = ShortArray(240)
  check("nothing queued is silence", q.read(out).isEmpty() && out.all { it == 0.toShort() }, true)
  q.offer("a", ShortArray(960) { 100 })
  check("under the prebuffer it waits", q.read(out).isEmpty() && out.all { it == 0.toShort() }, true)
  q.offer("a", ShortArray(960) { 100 })
  check("a full prebuffer starts the item", q.read(out), listOf(PcmPlaybackQueue.Event.Started("a")))
  check("it plays the samples", out.all { it == 100.toShort() }, true)
  check("10 ms of it heard", q.heard(), PcmHeard("a", 10))
  // The device's own buffer still holds what was written: it is taken off what was heard.
  check("what the device holds was not heard", q.heard(unheardSamples = 120), PcmHeard("a", 5))
  q.offer("b", ShortArray(240) { 200 })
  // 1920 samples of "a": eight reads of 240, the first already done.
  repeat(7) { q.read(out) }
  val events = q.read(out)
  check("the next item starts after the first", events, listOf(PcmPlaybackQueue.Event.Started("b")))
  check("dry: idle, said once", q.read(out), listOf(PcmPlaybackQueue.Event.Idle))
  check("still dry: nothing more", q.read(out), emptyList<PcmPlaybackQueue.Event>())
  // A short burst after the queue ran dry: under the prebuffer, it plays once nothing more has come for 100 ms.
  now = 1000
  q.offer("c", ShortArray(480) { 50 })
  now = 1099
  check("a short burst waits for the quiet", q.read(out).isEmpty(), true)
  now = 1100
  check("then plays", q.read(out), listOf(PcmPlaybackQueue.Event.Started("c")))
  // Held (interrupted): silent, nothing consumed.
  q.held = true
  val pending = q.pending
  q.read(out)
  check("held is silence", out.all { it == 0.toShort() }, true)
  check("held loses nothing", q.pending, pending)
  q.held = false
  q.gain = 0.5
  q.read(out)
  check("ducked plays at its gain", out[0], 25.toShort())
  q.gain = 1.0
  check("a flush says how much of the item was heard", q.flush(), PcmHeard("c", 20))
  check("a flush drops everything", q.pending, 0L)
  check("after a flush nothing plays", q.read(out).isEmpty() && out.all { it == 0.toShort() }, true)
  check("nothing playing: a flush hears nothing", q.flush(), null)
}

/** The microphone's tone cut into frames, carried as bytes, queued and played: the speaker plays the tone the microphone heard. */
fun loopback() {
  val q = PcmPlaybackQueue(24000, 80, 100) { 0L }
  val framer = PcmFramer(48000, 24000, 960) { frame -> q.offer("echo", Pcm16.fromBytes(Pcm16.toBytes(frame))) }
  framer.write(tone(48000, 1000.0, 48000))
  val played = ArrayList<Short>()
  val out = ShortArray(240)
  var started = 0
  repeat(100) { for (e in q.read(out)) if (e is PcmPlaybackQueue.Event.Started) started++; played.addAll(out.toList()) }
  check("the loopback starts once", started, 1)
  val expected = tone(24000, 1000.0, 24000)
  val worst = played.indices.maxOf { abs(played[it] - expected[it]) }
  check("the loopback plays the tone it heard (within 1 %)", worst < 330, true)
  check("and its level is the tone's", (Pcm16.level(played.toShortArray()) * 100).roundToInt(), (Pcm16.level(expected) * 100).roundToInt())
}

fun main() {
  bytes()
  levels()
  framing()
  queue()
  loopback()
  if (failed > 0) {
    println("pcm-stream-conformance: $failed of $cases cases failed")
    kotlin.system.exitProcess(1)
  }
  println("pcm-stream-conformance: $cases cases passed")
}
