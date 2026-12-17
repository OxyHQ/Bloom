// Bloom (media): AudioStream.bloom's API on iOS. The web streams through two AudioWorklets and Android through `AudioRecord` and
// `AudioTrack` on the voice path; iOS is to stream through `AVAudioEngine` with the input node's voice processing
// (`setVoiceProcessingEnabled(true)`: echo cancellation, noise suppression, gain control) under AVAudioSession's `playAndRecord`
// category in the `voiceChat` mode (`defaultToSpeaker`, `allowBluetooth`), an input tap converted to the stream's rate in frames of
// `frameMs`, and an `AVAudioPlayerNode` fed from the same jitter buffer the other platforms keep (a burst waits for `prebufferMs`, or
// 100 ms of quiet; a flush drops everything and says how much of the item was heard), with the session's interruptions and route
// changes as the stream's `interrupted` state.
//
// TODO(ios-audio-stream): that engine is not built yet: it is written and measured on a Mac with a device (it cannot be built where
// this runtime was last changed). Until then `start` asks for the microphone's permission, as on every platform, and answers
// `.unavailable`, and the stream says `.stopped`; `play`, `interrupt` and `setInputMuted` do nothing. docs/ios-status.md lists it.
import Foundation
import Observation

/// Where a stream is.
public enum AudioStreamState: String, Sendable, Hashable {
  /// Made, not started.
  case idle
  /// Opening the microphone and the speaker.
  case starting
  /// The microphone's frames go out and the speaker plays.
  case running
  /// Another sound has it for now: no frames go out and the speaker is silent, nothing queued is lost. It runs again by itself.
  case interrupted
  /// Over: stopped by the program or its task, or the microphone went away. Said once, last.
  case stopped
}

/// How `start` ended.
public enum AudioStreamStart: Equatable, Hashable, Sendable {
  /// The stream runs.
  case started
  /// The person said no, and can be asked again.
  case denied
  /// The person said no for good: only the system's settings can allow it (`Permissions.openSettings()`).
  case blocked
  /// There is no microphone or no live audio here, it is in use, or the stream was stopped (or had started) before.
  case unavailable
}

/// Where the speaker's sound comes out when no headset or Bluetooth device is connected.
public enum AudioStreamRoute: String, Sendable, Hashable {
  /// The loudspeaker, a speakerphone call's.
  case speaker
  /// The earpiece, held to the ear.
  case earpiece
}

/// Where the speaker's sound comes out now.
public enum AudioStreamOutput: String, Sendable, Hashable {
  /// The loudspeaker.
  case speaker
  /// The earpiece.
  case earpiece
  /// A wired or USB headset or headphones.
  case headset
  /// A Bluetooth headset, earbuds or a hearing aid.
  case bluetooth
}

/// How much of an item was heard when the speaker was interrupted.
public struct PlaybackPosition: Equatable, Hashable, Sendable {
  /// The item that was playing.
  public let item: String
  /// How many milliseconds of it were played.
  public let playedMs: Int

  public init(item: String, playedMs: Int) {
    self.item = item
    self.playedMs = playedMs
  }
}

/// The microphone and the speaker as live PCM16 streams: `start` it, hand its frames on, `play` what arrives, `stop` it.
@Observable
public final class AudioStream: @unchecked Sendable {
  /// Samples a second, both ways.
  public let sampleRate: Int
  /// Milliseconds of the microphone in each frame out.
  public let frameMs: Int
  /// Milliseconds a burst waits to have queued before it plays.
  public let prebufferMs: Int
  /// The speaker without a headset (`setRoute`).
  public private(set) var route: AudioStreamRoute
  /// Where the stream is.
  public private(set) var state: AudioStreamState = .idle
  /// The microphone's level now, 0 to 1 (0 while its frames are held back).
  public private(set) var inputLevel: Double = 0
  /// The speaker's level now, 0 to 1.
  public private(set) var outputLevel: Double = 0
  /// The item the speaker plays now; none when it is silent.
  public private(set) var playingItem: String? = nil
  /// Where the sound comes out now; none before it runs.
  public private(set) var activeRoute: AudioStreamOutput? = nil
  /// Whether the microphone's frames are held back (`setInputMuted`).
  public private(set) var isInputMuted: Bool = false
  private let onFrame: ([Int]) -> Void
  private let onPlaybackStarted: (String) -> Void
  private let onPlaybackIdle: () -> Void

  /// `onFrame` hears each frame of the microphone while the stream runs (on the capture's thread).
  public init(
    sampleRate: Int = 24000,
    frameMs: Int = 40,
    prebufferMs: Int = 80,
    route: AudioStreamRoute = .speaker,
    onFrame: @escaping ([Int]) -> Void,
    onPlaybackStarted: @escaping (String) -> Void = { _ in },
    onPlaybackIdle: @escaping () -> Void = {}
  ) {
    self.sampleRate = sampleRate
    self.frameMs = frameMs
    self.prebufferMs = prebufferMs
    self.route = route
    self.onFrame = onFrame
    self.onPlaybackStarted = onPlaybackStarted
    self.onPlaybackIdle = onPlaybackIdle
  }

  /// Asks for the microphone's permission when it can be asked, then opens the microphone and the speaker. Not yet on iOS
  /// (TODO(ios-audio-stream)): after the permission it answers `.unavailable` and the stream is `.stopped`.
  public func start(cancellation: TaskSignal? = nil) async -> AudioStreamStart {
    _ = cancellation
    if state != .idle { return .unavailable }
    let answer = await Permissions.request(.microphone)
    if answer == .blocked { return .blocked }
    if answer != .granted { return .denied }
    stop()
    return .unavailable
  }

  /// Queues `pcm` (PCM16 little-endian bytes) behind what is queued, as part of `item`. Nothing plays before `start` or after `stop`.
  public func play(_ pcm: [Int], item: String = "") {
    _ = (pcm, item)
  }

  /// Barge-in: everything queued is dropped and the speaker is silent at once. Gives how much of the item playing was heard; none
  /// when nothing was playing.
  public func interrupt() async -> PlaybackPosition? { nil }

  /// Holds the microphone's frames back (`true`) or sends them again; the microphone stays open, so it is instant.
  public func setInputMuted(_ muted: Bool) { isInputMuted = muted }

  /// The speaker or the earpiece when no headset or Bluetooth device is connected; `activeRoute` follows.
  public func setRoute(_ route: AudioStreamRoute) { self.route = route }

  /// Closes the microphone and the speaker and lets the sound go; `state` is `.stopped`. Safe to call more than once.
  public func stop() {
    if state == .stopped { return }
    state = .stopped
    inputLevel = 0
    outputLevel = 0
    playingItem = nil
    activeRoute = nil
  }
}
