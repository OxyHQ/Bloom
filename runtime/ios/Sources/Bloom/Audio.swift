// Bloom (media): `Audio.bloom` on iOS, the microphone recorded to a file the app owns, with the level of the voice as it goes.
//
//     let recorder = AudioRecorder(onLevel: { level in levels.append(level) })
//     switch await recorder.start() {
//     case .started: recording = true
//     case .blocked: await Permissions.openSettings()
//     default: say("The microphone is not available")
//     }
//     if let clip = await recorder.stop() { upload(clip.url) }     // clip.url is an .m4a
//     recorder.cancel()                                           // stops and throws the clip away
//
// `AVAudioRecorder` writes AAC in an MPEG-4 file (`audio/mp4`, mono, 44.1 kHz, 64 kbit/s: speech, as Android's `MediaRecorder`) in the
// app's temporary directory, under the audio session's play-and-record category while it records. `onLevel` hears the voice's peak
// level about 25 times a second on the main actor, 0 (silence) to 1: dBFS over a -60 floor, as Android reads `maxAmplitude`. A
// recording stops by itself at `maxDuration` seconds. `start` asks for the microphone first (`Permissions.request(.microphone)`;
// the app declares `NSMicrophoneUsageDescription`). Where there is no AVFoundation (Linux) `start` answers `.unavailable`.
import Foundation

#if canImport(AVFoundation)
import AVFoundation
#endif

/// How `start` ended.
public enum RecorderStart: Equatable, Hashable, Sendable {
  /// The microphone is recording.
  case started
  /// The person said no, and can be asked again.
  case denied
  /// The person said no for good: only the system's settings can allow it (`Permissions.openSettings()`).
  case blocked
  /// There is no microphone, or it is in use.
  case unavailable
}

/// A recording, as a file the app owns.
public struct RecordedAudio: Equatable, Hashable, Sendable {
  /// Where it is read from: a `file:` URL in the app's temporary directory.
  public let url: BloomURL
  /// Its file name.
  public let name: String
  /// Its size in bytes.
  public let size: Int?
  /// Its MIME type (`audio/mp4`).
  public let mimeType: String
  /// How long it lasts, in milliseconds.
  public let durationMs: Int

  public init(url: BloomURL, name: String, size: Int?, mimeType: String, durationMs: Int) {
    self.url = url
    self.name = name
    self.size = size
    self.mimeType = mimeType
    self.durationMs = durationMs
  }

  public func release() {
    PickedDocument(url: url, name: name, size: size, mimeType: mimeType).release()
  }
}

/// The microphone: `start` it, `stop` it for the clip.
public final class AudioRecorder: @unchecked Sendable {
  private let recording = Locked(false)
  private let generation = Locked(0)
  /// Whether it is recording now.
  public var isRecording: Bool {
    get { recording.withLock { $0 } }
    set { recording.withLock { $0 = newValue } }
  }
  /// The runtime's recorder.
  public let session: RecorderSession
  private let onLevel: (Double) -> Void

  /// `onLevel` hears the voice's level while it records; `maxDuration` (seconds) ends a recording by itself.
  public init(onLevel: @escaping (Double) -> Void, maxDuration: Int = 300) {
    self.onLevel = onLevel
    self.session = RecorderSession(maxDurationMs: maxDuration * 1000)
  }

  /// Asks for the permission when it can be asked, then starts recording.
  public func start() async -> RecorderStart {
    let active = generation.withLock { $0 += 1; return $0 }
    let answer = await Permissions.request(.microphone)
    guard generation.withLock({ $0 == active }) else { return .unavailable }
    if answer == .blocked { return .blocked }
    if answer != .granted { return .denied }
    do {
      try await session.start(onLevel: onLevel)
      guard generation.withLock({ $0 == active }) else { session.cancel(); return .unavailable }
      isRecording = true
      return .started
    } catch {
      return .unavailable
    }
  }

  /// Ends the recording and gives the clip: none when it was not recording or recorded nothing.
  public func stop() async -> RecordedAudio? {
    isRecording = false
    guard let parts = try? await session.stop(), parts.count >= 5, let url = BloomURL.parse(parts[0]) else { return nil }
    return RecordedAudio(url: url, name: parts[1], size: Int(parts[2]), mimeType: parts[3], durationMs: Int(parts[4]) ?? 0)
  }

  /// Ends the recording and throws the clip away.
  public func cancel() {
    generation.withLock { $0 += 1 }
    isRecording = false
    session.cancel()
  }
}

/// Why the recorder could not start or stop.
public struct RecorderError: Error, Equatable, Sendable {
  public let message: String
}

/// The runtime's recorder: the `AVAudioRecorder` running now, its file, when it began and the level poll.
public final class RecorderSession: @unchecked Sendable {
  let maxDurationMs: Int

  init(maxDurationMs: Int) { self.maxDurationMs = maxDurationMs }

  /// 0 to 1 from a level in dBFS (0 is full scale, AVAudioRecorder's floor -160): over a -60 floor.
  static func level(fromDbfs dbfs: Double) -> Double {
    if !dbfs.isFinite { return 0 }
    return min(1, max(0, (dbfs + 60) / 60))
  }

  /// A clip's duration in milliseconds from when it began to when it stopped, never past the recorder's limit.
  static func durationMs(startedAt: Double, stoppedAt: Double, maxDurationMs: Int) -> Int {
    let elapsed = max(0, Int(((stoppedAt - startedAt) * 1000).rounded()))
    return maxDurationMs > 0 ? min(elapsed, maxDurationMs) : elapsed
  }

  /// The recorder's file for a recording begun at `millis` (since 1970).
  static func fileName(millis: Int) -> String { "REC_\(millis).m4a" }

  #if canImport(AVFoundation)
  private struct Rig {
    var recorder: AVAudioRecorder?
    var file: Foundation.URL?
    var startedAt: Double = 0
    var poll: DispatchSourceTimer?
  }

  private let rig = Locked(Rig())

  /// A closure handed to the main queue as is: `onLevel` belongs to the program, which reads it on the main actor.
  private struct LevelSink: @unchecked Sendable {
    let hear: (Double) -> Void
  }

  /// The recorder handed to the main queue's poll.
  private struct RecorderRef: @unchecked Sendable {
    let recorder: AVAudioRecorder
  }

  func start(onLevel: @escaping (Double) -> Void) async throws {
    release(deleteFile: true)
    #if os(iOS)
    let audio = AVAudioSession.sharedInstance()
    try audio.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
    try audio.setActive(true)
    if !audio.isInputAvailable { throw RecorderError(message: "there is no microphone") }
    #endif
    let now = Date().timeIntervalSince1970
    try FileManager.default.createDirectory(at: FileBytes.directory, withIntermediateDirectories: true)
    let file = FileBytes.directory.appendingPathComponent(Self.fileName(millis: Int(now * 1000)))
    let settings: [String: Any] = [
      AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
      AVSampleRateKey: 44_100.0,
      AVNumberOfChannelsKey: 1,
      AVEncoderBitRateKey: 64_000,
    ]
    let recorder = try AVAudioRecorder(url: file, settings: settings)
    recorder.isMeteringEnabled = true
    let began = recorder.prepareToRecord()
      && (maxDurationMs > 0 ? recorder.record(forDuration: Double(maxDurationMs) / 1000) : recorder.record())
    if !began {
      recorder.stop()
      try? FileManager.default.removeItem(at: file)
      deactivate()
      throw RecorderError(message: "the microphone is in use")
    }
    let sink = LevelSink(hear: onLevel)
    let ref = RecorderRef(recorder: recorder)
    let poll = DispatchSource.makeTimerSource(queue: .main)
    poll.schedule(deadline: .now() + .milliseconds(40), repeating: .milliseconds(40))
    poll.setEventHandler {
      ref.recorder.updateMeters()
      let level = RecorderSession.level(fromDbfs: Double(ref.recorder.peakPower(forChannel: 0)))
      sink.hear(level)
    }
    rig.withLock { r in
      r.recorder = recorder
      r.file = file
      r.startedAt = now
      r.poll = poll
    }
    poll.resume()
  }

  /// The clip: its URL, name, size, MIME type and duration in milliseconds.
  func stop() async throws -> [String] {
    let (recorder, file, startedAt, poll) = rig.withLock { r -> (AVAudioRecorder?, Foundation.URL?, Double, DispatchSourceTimer?) in
      defer { r = Rig() }
      return (r.recorder, r.file, r.startedAt, r.poll)
    }
    poll?.cancel()
    guard let recorder, let file else { throw RecorderError(message: "not recording") }
    let duration = Self.durationMs(startedAt: startedAt, stoppedAt: Date().timeIntervalSince1970, maxDurationMs: maxDurationMs)
    recorder.stop()
    deactivate()
    let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
    if size <= 0 {
      // Stopped before it had any sound to keep.
      try? FileManager.default.removeItem(at: file)
      throw RecorderError(message: "nothing was recorded")
    }
    return [file.absoluteString, file.lastPathComponent, String(size), "audio/mp4", String(duration)]
  }

  func cancel() { release(deleteFile: true) }

  private func release(deleteFile: Bool) {
    let (recorder, file, poll) = rig.withLock { r -> (AVAudioRecorder?, Foundation.URL?, DispatchSourceTimer?) in
      defer { r = Rig() }
      return (r.recorder, r.file, r.poll)
    }
    poll?.cancel()
    guard let recorder else { return }
    recorder.stop()
    if deleteFile, let file { try? FileManager.default.removeItem(at: file) }
    deactivate()
  }

  private func deactivate() {
    #if os(iOS)
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    #endif
  }
  #else
  func start(onLevel: @escaping (Double) -> Void) async throws {
    _ = onLevel
    throw RecorderError(message: "there is no microphone here")
  }

  func stop() async throws -> [String] { throw RecorderError(message: "not recording") }

  func cancel() {}
  #endif
}
