// Bloom (media): Sound.bloom's `SoundPlayer` on iOS: a sound the app packs (in the bundle, by its name without the extension) or an
// address, played by an `AVAudioPlayer` (a remote address is fetched first), as the web plays an `<audio>` element and Android a
// `MediaPlayer`.
//
// The audio session (ADR 0017): a call that holds the session (`AudioStream`, `AudioRecorder`: the `playAndRecord` category) is left as it
// is, and every sound plays within it, where the call's voice comes out. Otherwise an `effect` plays in the `ambient` category (mixed
// with the person's music, silent under the ring switch), a `callTone` in `playback` mixed with others, and a `ringtone` in `playback`
// holding the sound (the person's music pauses) until it stops, when the session is given back to the others; `speech` (a reply read
// aloud) holds it the same way in the `spokenAudio` mode, and gives it back while it is paused. Where there is no AVFoundation (Linux) a
// sound ends at once, failed.
import Foundation
import Observation

#if canImport(AVFoundation)
import AVFoundation
#endif

/// What a sound is for: how it shares the device's sound.
public enum SoundUse: String, Sendable, Hashable {
  /// A short sound of the interface, beside whatever plays.
  case effect
  /// A call's own signal (a ringback, a connect or hang-up tone), where the call's voice comes out.
  case callTone
  /// A call coming in, at the ring's volume, holding the sound while it rings.
  case ringtone
  /// Speech the person asked to hear (a reply read aloud, a voice note), at the media volume, holding the sound while it plays.
  case speech
}

/// A sound the app packs or an address, played from its beginning, once or again and again.
@Observable
public final class SoundPlayer: @unchecked Sendable {
  /// The packed sound's name (`"voice-connect"`) or an address.
  public let source: String
  /// What it is for.
  public let use: SoundUse
  /// Whether it plays again and again until it is stopped.
  public let loops: Bool
  /// Whether it sounds now: started, not paused, not ended.
  public private(set) var isPlaying = false
  /// Whether it is held where it is (`pause()`), to go on with `resume()`.
  public private(set) var isPaused = false
  /// Whether the last play ended because its source would not play; false again at the next `play()`.
  public private(set) var failed = false
  @ObservationIgnored private let onEnded: () -> Void
  @ObservationIgnored private var plays = 0
  #if canImport(AVFoundation)
  @ObservationIgnored private var player: AVAudioPlayer?
  @ObservationIgnored private var watcher: SoundEndWatcher?
  @ObservationIgnored private var tookSession = false
  #endif

  /// `onEnded` hears it end, however it ends: played to its end, stopped, refused (`failed`).
  public init(_ source: String, use: SoundUse = .effect, loops: Bool = false, onEnded: @escaping () -> Void = {}) {
    self.source = source
    self.use = use
    self.loops = loops
    self.onEnded = onEnded
  }

  /// Plays it from its beginning; playing already, it starts again.
  public func play() {
    plays += 1
    let mine = plays
    release()
    isPlaying = true
    isPaused = false
    failed = false
    #if canImport(AVFoundation)
    Task { @MainActor in
      guard let data = await Self.bytes(of: source), mine == plays else {
        if mine == plays { ended(mine, failed: true) }
        return
      }
      guard let player = try? AVAudioPlayer(data: data) else {
        ended(mine, failed: true)
        return
      }
      player.numberOfLoops = loops ? -1 : 0
      let watcher = SoundEndWatcher { [weak self] failed in self?.ended(mine, failed: failed) }
      player.delegate = watcher
      self.watcher = watcher
      self.player = player
      // Paused while its bytes came: it waits for its resume.
      if isPaused { return }
      takeSession()
      if !player.play() { ended(mine, failed: true) }
    }
    #else
    ended(mine, failed: true)
    #endif
  }

  /// Holds it where it is, giving back the sound it holds. Safe to call when it is not playing.
  public func pause() {
    guard isPlaying else { return }
    isPlaying = false
    isPaused = true
    #if canImport(AVFoundation)
    player?.pause()
    giveSessionBack()
    #endif
  }

  /// Goes on from where `pause()` held it. Safe to call when it is not paused.
  public func resume() {
    guard isPaused else { return }
    isPaused = false
    isPlaying = true
    #if canImport(AVFoundation)
    // Its bytes still on their way: `play()`'s task starts it.
    guard let player else { return }
    takeSession()
    if !player.play() { ended(plays, failed: true) }
    #endif
  }

  /// Ends it where it is, paused or playing. Safe to call when it is not playing.
  public func stop() {
    guard isPlaying || isPaused else { return }
    ended(plays, failed: false)
  }

  private func ended(_ play: Int, failed: Bool) {
    // A sound started again ends the one before: only the one playing now says it ended.
    guard play == plays, isPlaying || isPaused else { return }
    release()
    self.failed = failed
    isPlaying = false
    isPaused = false
    onEnded()
  }

  private func release() {
    #if canImport(AVFoundation)
    player?.stop()
    player?.delegate = nil
    player = nil
    watcher = nil
    giveSessionBack()
    #endif
  }

  #if canImport(AVFoundation)
  /// The sound's bytes: the packed file of that name in the bundle, a file, or an address fetched.
  private static func bytes(of source: String) async -> Data? {
    if !source.contains("/"), !source.contains(":") {
      for ext in ["mp3", "m4a", "aac", "wav", "caf"] {
        if let url = Bundle.main.url(forResource: source, withExtension: ext) { return try? Data(contentsOf: url) }
      }
      return nil
    }
    guard let url = URL(string: source) else { return nil }
    if url.isFileURL { return try? Data(contentsOf: url) }
    return try? await URLSession.shared.data(from: url).0
  }

  /// The session for this sound, unless a call holds it (its category is `playAndRecord`): then the sound plays within the call's.
  private func takeSession() {
    #if os(iOS)
    let session = AVAudioSession.sharedInstance()
    if session.category == .playAndRecord { return }
    do {
      switch use {
      case .effect: try session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
      case .callTone: try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
      case .ringtone: try session.setCategory(.playback, mode: .default, options: [])
      case .speech: try session.setCategory(.playback, mode: .spokenAudio, options: [])
      }
      try session.setActive(true)
      tookSession = use == .ringtone || use == .speech
    } catch {}
    #endif
  }

  /// A ringtone or speech gives the sound back to the others (their music resumes); an effect and a tone took nothing from them.
  private func giveSessionBack() {
    #if os(iOS)
    guard tookSession else { return }
    tookSession = false
    // A call that took the session while it rang (`playAndRecord`) keeps it: deactivating it would cut the call.
    let session = AVAudioSession.sharedInstance()
    if session.category == .playAndRecord { return }
    try? session.setActive(false, options: .notifyOthersOnDeactivation)
    #endif
  }
  #endif
}

#if canImport(AVFoundation)
/// The player's delegate: the sound played to its end, or could not be decoded (failed).
private final class SoundEndWatcher: NSObject, AVAudioPlayerDelegate, @unchecked Sendable {
  let done: @Sendable (Bool) -> Void
  init(_ done: @escaping @Sendable (Bool) -> Void) { self.done = done }
  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    Task { @MainActor in self.done(!flag) }
  }
  func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
    Task { @MainActor in self.done(true) }
  }
}
#endif
