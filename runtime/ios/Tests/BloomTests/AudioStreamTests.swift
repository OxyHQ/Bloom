// `AudioStream`'s buffers on Swift (Sources/Bloom/AudioStreamBuffers.swift): the cases Android's PcmStreamConformance.kt reads
// (compiler/crates/native/tests/jvm), so iOS keeps the same rules as Android and the web's worklets: PCM16 bytes both ways, the
// microphone cut into frames at the stream's rate (resampled from the device's), the level, the speaker's jitter buffer (prebuffer, the
// idle rule, items, a dry queue, a hold, a duck, a flush) and a loopback of a tone through both.
import Foundation
import Testing
@testable import Bloom

private func tone(_ rate: Int, _ hz: Double, _ count: Int, amplitude: Double = 0.5, from: Int = 0) -> [Int16] {
  (0..<count).map { i in Int16((sin(2 * Double.pi * hz * Double(from + i) / Double(rate)) * amplitude * 32767).rounded()) }
}

/// A clock a test moves.
private final class TestClock: @unchecked Sendable {
  var now = 0
}

@Suite struct AudioStreamTests {
  @Test func bytesAreLittleEndianBothWays() {
    let samples: [Int16] = [0, 1, -1, 32767, -32768, 256]
    let wire = Pcm16.toBytes(samples)
    #expect(Array(wire.prefix(6)) == [0, 0, 1, 0, 255, 255])
    #expect(Pcm16.fromBytes(wire) == samples)
    #expect(Pcm16.fromBytes([1, 0, 7]) == [1])
  }

  @Test func levelsAreDBFSOverASixtyFloor() {
    #expect(Pcm16.level([Int16](repeating: 0, count: 64)) == 0)
    #expect((Pcm16.level([Int16](repeating: 32767, count: 64)) * 1000).rounded() == 1000)
    #expect((Pcm16.level([Int16](repeating: Int16(0.0316228 * 32768), count: 64)) * 100).rounded() == 50)
  }

  @Test func theMicrophoneIsCutIntoFramesAtTheStreamsRate() {
    var frames: [[Int16]] = []
    let same = PcmFramer(deviceRate: 24000, streamRate: 24000, frameSamples: 960) { frames.append($0) }
    let input = tone(24000, 440, 2400)
    same.write(Array(input[0..<700]))
    same.write(Array(input[700..<2400]))
    #expect(frames.count == 2)
    #expect(frames[0] + frames[1] == Array(input.prefix(1920)))

    frames = []
    let down = PcmFramer(deviceRate: 48000, streamRate: 24000, frameSamples: 960) { frames.append($0) }
    let high = tone(48000, 440, 48000)
    var at = 0
    while at < high.count {
      let n = min(441, high.count - at)
      down.write(Array(high[at..<(at + n)]))
      at += n
    }
    #expect(frames.count == 25)
    let expected = tone(24000, 440, 24000)
    let got = frames.flatMap { $0 }
    #expect(got.indices.map { abs(Int(got[$0]) - Int(expected[$0])) }.max()! < 330)

    frames = []
    let up = PcmFramer(deviceRate: 16000, streamRate: 24000, frameSamples: 480) { frames.append($0) }
    up.write(tone(16000, 300, 16000))
    #expect(frames.count == 49)
    up.write(tone(16000, 300, 160, from: 16000))
    #expect(frames.count == 50)
  }

  @Test func theSpeakersJitterBuffer() {
    let clock = TestClock()
    let q = PcmPlaybackQueue(streamRate: 24000, prebufferMs: 80, idleMs: 100) { clock.now }
    var out = [Int16](repeating: 0, count: 240)
    #expect(q.read(&out).isEmpty && out.allSatisfy { $0 == 0 })
    q.offer("a", [Int16](repeating: 100, count: 960))
    #expect(q.read(&out).isEmpty && out.allSatisfy { $0 == 0 })
    q.offer("a", [Int16](repeating: 100, count: 960))
    #expect(q.read(&out) == [.started("a")])
    #expect(out.allSatisfy { $0 == 100 })
    #expect(q.heard() == PcmHeard(itemId: "a", playedMs: 10))
    #expect(q.heard(unheardSamples: 120) == PcmHeard(itemId: "a", playedMs: 5))
    q.offer("b", [Int16](repeating: 200, count: 240))
    for _ in 0..<7 { _ = q.read(&out) }
    #expect(q.read(&out) == [.started("b")])
    #expect(q.read(&out) == [.idle])
    #expect(q.read(&out).isEmpty)
    clock.now = 1000
    q.offer("c", [Int16](repeating: 50, count: 480))
    clock.now = 1099
    #expect(q.read(&out).isEmpty)
    clock.now = 1100
    #expect(q.read(&out) == [.started("c")])
    q.held = true
    let pending = q.pending
    _ = q.read(&out)
    #expect(out.allSatisfy { $0 == 0 } && q.pending == pending)
    q.held = false
    q.gain = 0.5
    _ = q.read(&out)
    #expect(out[0] == 25)
    q.gain = 1
    #expect(q.flush() == PcmHeard(itemId: "c", playedMs: 20))
    #expect(q.pending == 0)
    #expect(q.read(&out).isEmpty && out.allSatisfy { $0 == 0 })
    #expect(q.flush() == nil)
  }

  @Test func aLoopbackPlaysTheToneTheMicrophoneHeard() {
    let q = PcmPlaybackQueue(streamRate: 24000, prebufferMs: 80, idleMs: 100) { 0 }
    let framer = PcmFramer(deviceRate: 48000, streamRate: 24000, frameSamples: 960) { frame in
      q.offer("echo", Pcm16.fromBytes(Pcm16.toBytes(frame)))
    }
    framer.write(tone(48000, 1000, 48000))
    var played: [Int16] = []
    var out = [Int16](repeating: 0, count: 240)
    var started = 0
    for _ in 0..<100 {
      for event in q.read(&out) { if case .started = event { started += 1 } }
      played += out
    }
    #expect(started == 1)
    let expected = tone(24000, 1000, 24000)
    #expect(played.indices.map { abs(Int(played[$0]) - Int(expected[$0])) }.max()! < 330)
    #expect((Pcm16.level(played) * 100).rounded() == (Pcm16.level(expected) * 100).rounded())
  }

  /// #2231's surface: a stream says why it ended, once, and its sound can be silenced (the level then 0).
  @Test func aStreamSaysWhyItEndedOnceAndItsSoundMutes() {
    final class Heard: @unchecked Sendable { var reasons: [AudioStreamStopReason] = [] }
    let heard = Heard()
    let stream = AudioStream(onFrame: { _ in }, onStopped: { heard.reasons.append($0) })
    #expect(stream.stopReason == nil && !stream.isOutputMuted)
    stream.setOutputMuted(true)
    #expect(stream.isOutputMuted && stream.outputLevel == 0)
    stream.stop()
    stream.stop()
    #expect(stream.state == .stopped && stream.stopReason == .requested && heard.reasons == [.requested])
  }
}
