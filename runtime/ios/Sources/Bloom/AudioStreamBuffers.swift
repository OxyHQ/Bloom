// `AudioStream`'s buffers on Swift, with no AVFoundation in them (`AudioStream.swift` drives them; AudioStreamTests reads them on any
// host): PCM16 to and from the bytes a WebSocket carries, the microphone cut into frames at the stream's rate (resampled when the device
// records at another), the level a buffer reads at, and the speaker's jitter buffer. The same rules as Android's `PcmStream.kt` and the
// web's worklets (`runtime/web/src/audio-stream-worklet.js`): a burst waits for `prebufferMs` of it, or for nothing more to come for
// `idleMs`; a queue that runs dry says idle and waits again; a flush drops everything at once and says how much of the item playing was
// heard.
import Foundation

enum Pcm16 {
  /// Little-endian bytes (0 to 255, a WebSocket's binary message) to samples; an odd last byte is dropped.
  static func fromBytes(_ bytes: [Int]) -> [Int16] {
    let count = bytes.count / 2
    var out = [Int16](repeating: 0, count: count)
    for i in 0..<count {
      out[i] = Int16(bitPattern: UInt16(truncatingIfNeeded: (bytes[2 * i] & 0xFF) | ((bytes[2 * i + 1] & 0xFF) << 8)))
    }
    return out
  }

  /// Samples to little-endian bytes (0 to 255, as `WebSocket.sendBytes` takes them).
  static func toBytes(_ samples: [Int16]) -> [Int] {
    var out = [Int]()
    out.reserveCapacity(samples.count * 2)
    for sample in samples {
      let value = Int(UInt16(bitPattern: sample))
      out.append(value & 0xFF)
      out.append((value >> 8) & 0xFF)
    }
    return out
  }

  /// 0 to 1 from an RMS of full scale (0 to 1): dBFS over a -60 floor, `AudioRecorder`'s scale.
  static func levelOfRMS(_ rms: Double) -> Double {
    guard rms > 0 else { return 0 }
    return min(1, max(0, (20 * log10(rms) + 60) / 60))
  }

  /// The level of `samples`.
  static func level(_ samples: [Int16]) -> Double { level(samples, count: samples.count) }

  /// The level of the first `count` samples of `samples`.
  static func level(_ samples: [Int16], count: Int) -> Double {
    let n = min(count, samples.count)
    guard n > 0 else { return 0 }
    var sum = 0.0
    for i in 0..<n {
      let s = Double(samples[i]) / 32768
      sum += s * s
    }
    return levelOfRMS((sum / Double(n)).squareRoot())
  }

  /// A sample of full scale -1 to 1 (a Core Audio float) as PCM16.
  static func sample(_ value: Float) -> Int16 {
    Int16(max(-32768, min(32767, (Double(value) * 32768).rounded())))
  }
}

/// The microphone as frames of `frameSamples` samples at `streamRate`, from buffers read at `deviceRate`: copied as they are when the two
/// rates are the same, resampled by linear interpolation across buffers otherwise. `onFrame` hears each frame as it fills. Used on one
/// thread (the capture's).
final class PcmFramer: @unchecked Sendable {
  private let deviceRate: Int
  private let streamRate: Int
  private let frameSamples: Int
  private let onFrame: ([Int16]) -> Void
  private let step: Double
  private var frame: [Int16]
  private var filled = 0
  private var at = 0.0
  private var previous: Int16 = 0

  init(deviceRate: Int, streamRate: Int, frameSamples: Int, onFrame: @escaping ([Int16]) -> Void) {
    self.deviceRate = deviceRate
    self.streamRate = streamRate
    self.frameSamples = max(1, frameSamples)
    self.onFrame = onFrame
    self.step = Double(deviceRate) / Double(streamRate)
    self.frame = [Int16](repeating: 0, count: max(1, frameSamples))
  }

  private func push(_ sample: Int16) {
    frame[filled] = sample
    filled += 1
    if filled == frameSamples {
      let done = frame
      filled = 0
      onFrame(done)
    }
  }

  /// The first `count` samples of `input`, in the device's rate.
  func write(_ input: [Int16], count: Int? = nil) {
    let count = min(count ?? input.count, input.count)
    guard count > 0 else { return }
    if deviceRate == streamRate {
      for i in 0..<count { push(input[i]) }
      return
    }
    while at <= Double(count - 1) {
      let i = at < 0 ? -1 : Int(at)
      let f = at - Double(i)
      let a = i < 0 ? Double(previous) : Double(input[i])
      let b = i + 1 < count ? Double(input[i + 1]) : a
      push(Int16(max(-32768, min(32767, Int(a + (b - a) * f)))))
      at += step
    }
    at -= Double(count)
    previous = input[count - 1]
  }
}

/// How much of an item was heard.
struct PcmHeard: Equatable {
  let itemId: String
  let playedMs: Int
}

/// The speaker's jitter buffer, in the stream's samples. `offer` queues a chunk of an item; `read` fills the device's buffer from it
/// (silence while it waits for a burst, and while `held`), counting what each item played; `flush` drops everything. Thread-safe: the
/// program offers and flushes on its thread while the speaker reads on its own. `clockMs` is the time a chunk arrived, for the idle rule.
final class PcmPlaybackQueue: @unchecked Sendable {
  /// What `read` saw happen, in order: an item started, or the queue ran dry.
  enum Event: Equatable {
    case started(String)
    case idle
  }

  private final class Chunk {
    let itemId: String
    let samples: [Int16]
    var at = 0
    init(itemId: String, samples: [Int16]) {
      self.itemId = itemId
      self.samples = samples
    }
    var left: Int { samples.count - at }
  }

  private let streamRate: Int
  private let prebuffer: Int
  private let idle: Int
  private let clockMs: @Sendable () -> Int
  private let lock = NSLock()
  private var queue: [Chunk] = []
  private var head = 0
  private var queued = 0
  private var buffering = true
  private var lastChunkAt = 0
  private var item: String?
  private var played = 0
  private var heldValue = false
  private var gainValue = 1.0

  private func locked<R>(_ body: () -> R) -> R {
    lock.lock()
    defer { lock.unlock() }
    return body()
  }

  init(streamRate: Int, prebufferMs: Int, idleMs: Int, clockMs: @escaping @Sendable () -> Int) {
    self.streamRate = streamRate
    self.prebuffer = streamRate * prebufferMs / 1000
    self.idle = idleMs
    self.clockMs = clockMs
  }

  /// Silent without consuming (the stream is interrupted): nothing queued is lost.
  var held: Bool {
    get { locked { heldValue } }
    set { locked { heldValue = newValue } }
  }

  /// The samples played are multiplied by it (ducked under a short sound).
  var gain: Double {
    get { locked { gainValue } }
    set { locked { gainValue = newValue } }
  }

  /// The item playing now.
  var playing: String? { locked { item } }

  /// Samples queued and not yet played.
  var pending: Int { locked { queued } }

  func offer(_ itemId: String, _ samples: [Int16]) {
    guard !samples.isEmpty else { return }
    let now = clockMs()
    locked {
      queue.append(Chunk(itemId: itemId, samples: samples))
      queued += samples.count
      lastChunkAt = now
    }
  }

  /// Fills the first `count` samples of `out` (all of them: silence where there is nothing to play) and returns what happened. The
  /// samples written are what the device plays next, so an item's played count is ahead of the ear by the device's own buffer, which
  /// `flush`'s caller takes off.
  func read(_ out: inout [Int16], count: Int? = nil) -> [Event] {
    let n = min(count ?? out.count, out.count)
    var events: [Event] = []
    let now = clockMs()
    lock.lock()
    defer { lock.unlock() }
    if heldValue {
      for k in 0..<n { out[k] = 0 }
      return events
    }
    if buffering {
      let ready = queued >= prebuffer || (queued > 0 && now - lastChunkAt >= idle)
      if !ready {
        for k in 0..<n { out[k] = 0 }
        return events
      }
      buffering = false
    }
    let g = gainValue
    for k in 0..<n {
      guard head < queue.count else {
        out[k] = 0
        if !buffering {
          buffering = true
          events.append(.idle)
        }
        continue
      }
      let chunk = queue[head]
      if chunk.itemId != item {
        item = chunk.itemId
        played = 0
        events.append(.started(chunk.itemId))
      }
      let s = chunk.samples[chunk.at]
      chunk.at += 1
      out[k] = g == 1 ? s : Int16(max(-32768, min(32767, Int(Double(s) * g))))
      played += 1
      queued -= 1
      if chunk.left == 0 {
        head += 1
        // The played chunks go once they are a good share of the queue, not one by one.
        if head > 32 && head * 2 > queue.count {
          queue.removeFirst(head)
          head = 0
        }
      }
    }
    return events
  }

  private func heardLocked(_ unheardSamples: Int) -> PcmHeard? {
    guard let id = item else { return nil }
    return PcmHeard(itemId: id, playedMs: max(0, played - unheardSamples) * 1000 / streamRate)
  }

  /// Milliseconds of the item playing that were played, less `unheardSamples` still in the device's buffer.
  func heard(unheardSamples: Int = 0) -> PcmHeard? { locked { heardLocked(unheardSamples) } }

  /// Drops everything queued and says how much of the item playing was heard (`unheardSamples` as `heard`).
  func flush(unheardSamples: Int = 0) -> PcmHeard? {
    locked {
      let answer = heardLocked(unheardSamples)
      queue.removeAll()
      head = 0
      queued = 0
      buffering = true
      item = nil
      played = 0
      return answer
    }
  }
}
