// The app's one audio session (`Bloom/AudioSession.bloom` of the standard library, ADR 0017), for the SwiftUI runtime: whether media
// plays with sound, one choice for the whole app kept across launches, that every `VideoPlayer` reads (a player sounds unless it says
// `isMuted` or the session is muted). The silent switch: a sound restored at launch plays in AVAudioSession's ambient category, which the
// switch silences; the person's own unmute in this launch takes the playback category, which plays through it (as Instagram does).
// The volume buttons (AVAudioSession's `outputVolume`): up turns the app's sound on, down to nothing turns it off.
#if canImport(SwiftUI)
import Foundation
import Observation
import Bloom
#if canImport(AVFAudio)
import AVFAudio
#endif

@MainActor
@Observable
public final class AudioSession {
  /// The app's one session, read from what the person chose last time (sound where nothing was saved, as on Android).
  public static let shared = AudioSession(store: KeyValueStore(name: "bloom.audio"))

  /// Posted when the session changes: each player's engine follows it.
  static let changed = Notification.Name("BloomAudioSessionChanged")

  private let store: KeyValueStore
  /// The person unmuted in this launch: the playback category, through the silent switch.
  private var unmutedNow = false

  /// Whether media plays without sound.
  public private(set) var isMuted: Bool = false
  /// Nothing holds a chosen sound back on iOS: the silent switch is the system's own (the ambient category).
  public private(set) var isLocked: Bool = false

  #if canImport(AVFAudio) && !os(macOS)
  private var volume: NSKeyValueObservation?
  private var released: NSObjectProtocol?
  #endif

  public init(store: KeyValueStore) {
    self.store = store
    isMuted = store.string("muted") == "true"
    apply()
    #if canImport(AVFAudio) && !os(macOS)
    volume = AVAudioSession.sharedInstance().observe(\.outputVolume, options: [.old, .new]) { [weak self] _, change in
      guard let now = change.newValue, let before = change.oldValue else { return }
      // KVO calls on any thread: the session is the main actor's.
      Task { @MainActor [weak self] in
        guard let self else { return }
        if now > before, self.isMuted { self.setMuted(false) } else if now <= 0, !self.isMuted { self.setMuted(true) }
      }
    }
    // A call (`AudioStream`) held the session: once it lets it go, the media's own choice is the session's again.
    released = NotificationCenter.default.addObserver(forName: AudioStream.sessionReleased, object: nil, queue: .main) { [weak self] _ in
      Task { @MainActor [weak self] in self?.apply() }
    }
    #endif
  }

  /// Sound on or off for the whole app, kept for the next launch.
  public func setMuted(_ muted: Bool) {
    isMuted = muted
    if !muted { unmutedNow = true }
    store.set(muted ? "true" : "false", for: "muted")
    apply()
    NotificationCenter.default.post(name: AudioSession.changed, object: nil)
  }

  /// A mute button pressed.
  public func toggleMuted() { setMuted(!isMuted) }

  private func apply() {
    #if canImport(AVFAudio) && !os(macOS)
    // A call holds the session (its `playAndRecord` voice chat): the media's category waits until it lets it go.
    if AudioStream.holdsSession { return }
    let category: AVAudioSession.Category = isMuted || !unmutedNow ? .ambient : .playback
    try? AVAudioSession.sharedInstance().setCategory(category, mode: .moviePlayback)
    #endif
  }
}
#endif
