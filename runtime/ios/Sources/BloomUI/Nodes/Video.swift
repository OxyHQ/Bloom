// `Video` and `VideoPlayer` (the standard library's `Bloom.Video`) on SwiftUI: a player of one video, AVPlayer's shape, and the
// picture of it, with Bloom's player over it under `.controls(.automatic)` — the one the DOM (`video-controls.ts`) and Android
// (`VideoControls.kt`) draw, on Bloom's toolbar islands of glass: at the foot the progress bar (a segment per chapter, the played
// part in the tint, the buffered part lighter, the knob at the playhead) over a row of islands: play / pause and the speaker, each
// round, the time, the chapter pill when the media has chapters, and one group with the autoplay switch (`.autoplayNext`),
// settings (the speed, the audio language where the stream has two or more audio renditions, and what a phone's toolbar left out; a "4K" /
// "HD" badge from the picture's height), AirPlay, picture in
// picture and full screen. A player under 600 wide draws fewer (`videoPlayerItems`). The controls show while it is paused and hide
// 3 s after it plays; a tap on the picture shows or hides them (it never plays or pauses: the play button does), a double tap on a
// side third skips ten seconds. In the middle nothing stays but Bloom's spinner while it waits for data (after 400 ms, so a quick load
// never flashes it), and at the end the kit's round button is the replay; a video that fails says so, with a retry.
//
// One video plays at a time: a player that starts pauses the one that played before (the DOM's and Android's pool of one
// decoder), except a kept one (`keepAlive(true)`, the shell's media dock), which plays on through scrolling and covered screens
// and is told when another starts with its sound. The engine is AVFoundation where there is one; elsewhere (the Linux
// type-check) the API stands with no engine.
#if canImport(SwiftUI)
import Foundation
import SwiftUI
import Observation
import Bloom
#if canImport(AVFoundation)
import AVFoundation
#endif
#if canImport(MediaPlayer) && canImport(UIKit)
import MediaPlayer
#endif
#if canImport(AVKit) && canImport(UIKit)
import AVKit
import UIKit
#endif

/// A player of one video (the standard library's `VideoPlayer`): the app makes it, holds it in a `@State`, hands it to
/// `Video(player:)` and drives it; its position, length and state follow the playback.
@MainActor
@Observable
public final class VideoPlayer {
  public let url: BloomURL
  public var isMuted: Bool = false { didSet { engine.muted(silentNow) } }
  /// Silent when it says so or when the app's audio session is muted (`AudioSession`, ADR 0017).
  public var isSilent: Bool { isMuted || AudioSession.shared.isMuted }
  /// Started by `.autoplay()` as its view came on screen (a feed's preview), not by the reader or the app: beside a kept player playing
  /// with its sound (the shell's dock) it plays silent and takes nothing from it (Android's `MediaSound`, the DOM's `videoSilentBeside`).
  @ObservationIgnored var preview = false
  /// Whether its AVPlayer plays silent: of its own (`isSilent`), or as a preview beside a kept player playing with its sound.
  var silentNow: Bool { isSilent || (preview && !isKeptAlive && BloomKeptVideos.sounding(except: self)) }
  public var loops: Bool = false
  public internal(set) var currentTime: Double = 0
  public internal(set) var duration: Double = 0
  public internal(set) var isPlaying: Bool = false
  /// What the controls draw: the buffered position, waiting for data, a failure, the picture's shape (0 before), the ends reached.
  var buffered: Double = 0
  var waiting: Bool = false
  var failed: Bool = false
  var ratio: Double = 0
  /// The picture's height in lines (0 before it is known): the quality badge.
  var height: Double = 0
  var ended: Int = 0
  var rate: Float = 1 { didSet { engine.rate(rate, playing: isPlaying) } }
  /// Paused by the reader with the controls: autoplay leaves it paused until they play it again.
  var held = false
  /// The original file behind an HLS playlist (`.fallback(…)`), played from where it was once the playlist fails.
  @ObservationIgnored var fallback: String? = nil
  /// Whether it plays `fallback` now.
  @ObservationIgnored var failedOver = false
  /// What it plays: its URL, or its fallback once the URL failed.
  var source: String {
    if failedOver, let fallback { return fallback }
    return PackedVideo.source(url)
  }
  /// The language the app says the reader hears by default (`.audioLanguage(…)`), read as the stream's audio renditions become known.
  @ObservationIgnored var audioLanguage: String? = nil
  /// The stream's audio renditions, where it has two or more (an `EXT-X-MEDIA:TYPE=AUDIO` each), and the one heard: the settings' Audio menu.
  var audios: [VideoAudioOption] = []
  var audioChoice: Int = -1
  @ObservationIgnored lazy var engine = VideoEngine(player: self)
  /// Whether it was ever asked to play: a kept player paused since (in the dock) stays paused as its page shows it again.
  @ObservationIgnored var played = false
  /// The player that plays now, never a kept one: the one before it pauses as another starts.
  static weak var current: VideoPlayer?
  /// It autoplays (`.autoplay()`) and its view is on screen: back in front, it may start again as autoplay starts it.
  @ObservationIgnored var autoplayShown = false
  #if canImport(AVKit) && canImport(UIKit)
  /// The picture in picture of the view that draws it: a video floating, or set to float as the app leaves, plays on behind it.
  @ObservationIgnored weak var pictureInPicture: AVPictureInPictureController?
  #endif

  /// Whether it floats in picture in picture, or starts to as the app leaves the front.
  var floats: Bool {
    #if canImport(AVKit) && canImport(UIKit)
    guard let pip = pictureInPicture else { return false }
    if pip.isPictureInPictureActive { return true }
    #if os(iOS)
    if #available(iOS 14.2, *) { return pip.canStartPictureInPictureAutomaticallyFromInline }
    #endif
    #endif
    return false
  }

  public init(url: BloomURL) {
    self.url = url
  }

  /// Starts or resumes playing (from the start when it is at its end), pausing the player that played before. A kept player
  /// (`keepAlive(true)`) is never that one: it plays on, and is told it was superseded when this one starts with its sound.
  public func play() {
    preview = false
    start()
  }

  /// `.autoplay()` starts it as its view comes on screen: a preview, silent beside a kept player playing with its sound.
  func autoplay() {
    if !isPlaying { preview = true }
    start()
  }

  private func start() {
    BloomVideoLifecycle.starting(self)
    BloomKeptVideos.starting(self)
    if let other = Self.current, other !== self, !other.isKeptAlive, !(isKeptAlive && isSilent) { other.pause() }
    if !isKeptAlive { Self.current = self }
    played = true
    if duration > 0 && currentTime >= duration - 0.25 { seek(to: 0) }
    isPlaying = true
    engine.muted(silentNow)
    engine.play(rate: rate)
  }

  /// Pauses, keeping the position.
  public func pause() {
    BloomVideoLifecycle.stopped(self)
    isPlaying = false
    engine.pause()
  }

  /// Moves to `seconds` from the start.
  public func seek(to seconds: Double) {
    currentTime = max(0, seconds)
    engine.seek(currentTime)
  }

  /// Plays audio rendition `index` of `audios` from now on, the position kept, and keeps its language on this device.
  func chooseAudio(_ index: Int) { engine.chooseAudio(index) }

  /// Loads the source again from where it was (a retry after it failed).
  func reload() {
    failed = false
    engine.reload()
  }

  /// Keeps it playing as the reader moves through the app (the shell's media dock holds its picture while its page is away), as
  /// the DOM's and Android's pools keep it: another player starting never pauses it, a view of it that disappears (scrolled away,
  /// its screen covered) leaves it playing, and its one AVPlayer goes on as it is in the next view of it (the dock), its position
  /// and buffer untouched. `onSuperseded` runs when another video starts with its sound while this one plays (a silent one, a
  /// feed's muted preview, does not). `keepAlive(false)` makes it an ordinary player again.
  public func keepAlive(_ on: Bool, onSuperseded: @escaping () -> Void = {}) {
    if on {
      // Kept, it is the reader's playback, whatever started it.
      preview = false
      BloomKeptVideos.entries[ObjectIdentifier(self)] = BloomKeptVideos.Entry(player: self, superseded: onSuperseded)
      BloomKeptVideos.listen()
      if Self.current === self { Self.current = nil }
    } else {
      BloomKeptVideos.entries.removeValue(forKey: ObjectIdentifier(self))
    }
  }

  /// Whether it is kept alive (`keepAlive(true)`).
  public var isKeptAlive: Bool { BloomKeptVideos.isKept(self) }
}

/// Every player as the app leaves the front and comes back (Android's `MediaLifecycle`, the DOM's `followPage`), followed from the
/// first that plays on: leaving pauses every player playing but one that floats in picture in picture; back in front, nothing plays
/// again with its sound, only a silent preview autoplaying on screen, as autoplay starts it.
@MainActor
enum BloomVideoLifecycle {
  private struct Weak { weak var player: VideoPlayer? }

  private static var playing: [ObjectIdentifier: Weak] = [:]
  private static var paused: [Weak] = []
  private static var inFront = true
  private static var following = false

  static func starting(_ player: VideoPlayer) {
    if !following {
      following = true
      AppLifecycle.onChange { front in moved(front: front) }
    }
    playing[ObjectIdentifier(player)] = Weak(player: player)
  }

  static func stopped(_ player: VideoPlayer) {
    playing[ObjectIdentifier(player)] = nil
  }

  /// The app came to the front or left it (`AppLifecycle`; a test calls it).
  static func moved(front: Bool) {
    if front == inFront { return }
    inFront = front
    if !front {
      for player in playing.values.compactMap(\.player) where !player.floats {
        player.pause()
        paused.append(Weak(player: player))
      }
      return
    }
    let back = paused.compactMap(\.player)
    paused = []
    for player in back where !player.isPlaying && !player.held && player.isSilent && player.autoplayShown { player.autoplay() }
  }
}

/// The players kept alive (`keepAlive(true)`) and what each is told when another video with its sound starts.
@MainActor
enum BloomKeptVideos {
  struct Entry {
    weak var player: VideoPlayer?
    let superseded: () -> Void
  }

  static var entries: [ObjectIdentifier: Entry] = [:]
  private static var sessionObserver: NSObjectProtocol?

  /// Whether `player` is kept alive.
  static func isKept(_ player: VideoPlayer) -> Bool { entries[ObjectIdentifier(player)]?.player != nil }

  /// `player` starting: unless it is kept itself or silent (`.muted()`, a feed's preview, or the session muted), the kept players
  /// that are playing are told they are superseded (Android's `VideoPool.supersede`, the DOM's `claimSound`).
  static func starting(_ player: VideoPlayer) {
    if isKept(player) || player.silentNow { return }
    supersede(except: player)
  }

  /// Whether a kept player other than `player` plays with its sound now: a preview beside it plays silent.
  static func sounding(except player: VideoPlayer) -> Bool {
    entries.values.contains { entry in
      guard let other = entry.player, other !== player else { return false }
      return other.isPlaying && !other.isSilent
    }
  }

  /// The kept players playing, but `player`, are told another source holds the sound.
  static func supersede(except player: VideoPlayer? = nil) {
    entries = entries.filter { $0.value.player != nil }
    for entry in Array(entries.values) {
      if let other = entry.player, other !== player, other.isPlaying { entry.superseded() }
    }
  }

  /// The app's sound turned on (`AudioSession`): a video playing with its sound now holds it, and a kept one playing beside it
  /// yields (Android's `VideoPool.soundOn`).
  static func soundOn() {
    guard let playing = VideoPlayer.current, playing.isPlaying, !isKept(playing), !playing.silentNow else { return }
    supersede(except: playing)
  }

  /// Follows the session once a player is kept.
  static func listen() {
    if sessionObserver != nil { return }
    sessionObserver = NotificationCenter.default.addObserver(forName: AudioSession.changed, object: nil, queue: .main) { _ in
      MainActor.assumeIsolated { soundOn() }
    }
  }
}

#if canImport(AVFoundation)
/// The player's AVPlayer, made as it first plays or is drawn, and what it reports back.
@MainActor
final class VideoEngine {
  private unowned let player: VideoPlayer
  private(set) var av: AVPlayer?
  private var observers: [NSObjectProtocol] = []
  private var sessionObserver: NSObjectProtocol?
  private var timeObserver: Any?
  private var keyValue: [NSKeyValueObservation] = []
  /// The playing item's audio renditions, as AVFoundation lists them (`player.audios` are theirs, in order).
  private var audioGroup: AVMediaSelectionGroup?

  init(player: VideoPlayer) { self.player = player }

  /// The AVPlayer, made with its item and its observers the first time it is asked for.
  func ensure() -> AVPlayer? {
    if let av { return av }
    guard let url = URL(string: player.source) else { return nil }
    let av = AVPlayer(url: url)
    av.isMuted = player.silentNow
    self.av = av
    // The app's sound turned on or off by any video's button: this one follows.
    sessionObserver = NotificationCenter.default.addObserver(forName: AudioSession.changed, object: nil, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.av?.isMuted = self?.player.silentNow ?? true }
    }
    observe(av)
    return av
  }

  private func observe(_ av: AVPlayer) {
    timeObserver = av.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.25, preferredTimescale: 600), queue: .main) { [weak self] time in
      MainActor.assumeIsolated { self?.tick(time) }
    }
    keyValue.append(av.observe(\.timeControlStatus, options: [.new]) { [weak self] av, _ in
      let waiting = av.timeControlStatus == .waitingToPlayAtSpecifiedRate
      DispatchQueue.main.async { MainActor.assumeIsolated { self?.player.waiting = waiting } }
    })
    if let item = av.currentItem { observeItem(item) }
  }

  /// The audio renditions of `item` once its playlist is read: with two or more the player lists them (the settings' Audio menu) and the
  /// one to hear first is selected before any audio plays (`videoPickAudio`: the reader's language, else `.audioLanguage`, else the
  /// playlist's default); one rendition, or none, leaves the item exactly as it was.
  private func loadAudio(_ item: AVPlayerItem) {
    Task { @MainActor [weak self] in
      guard let group = try? await item.asset.loadMediaSelectionGroup(for: .audible) else { return }
      guard let self, self.av?.currentItem === item else { return }
      let options = group.options
      guard options.count >= 2 else { return }
      let tracks = options.map {
        VideoAudioOption(name: $0.displayName, language: $0.extendedLanguageTag ?? $0.locale?.identifier ?? "")
      }
      let first = videoPickAudio(tracks, remembered: VideoAudioChoice.remembered(), preferred: self.player.audioLanguage)
      if first >= 0 { item.select(options[first], in: group) }
      let heard = item.currentMediaSelection.selectedMediaOption(in: group)
      self.audioGroup = group
      self.player.audios = tracks
      self.player.audioChoice = heard.flatMap { options.firstIndex(of: $0) } ?? max(first, 0)
    }
  }

  func chooseAudio(_ index: Int) {
    guard let item = av?.currentItem, let group = audioGroup, group.options.indices.contains(index),
      player.audios.indices.contains(index)
    else { return }
    item.select(group.options[index], in: group)
    player.audioChoice = index
    VideoAudioChoice.remember(player.audios[index].language)
  }

  private func observeItem(_ item: AVPlayerItem) {
    loadAudio(item)
    keyValue.append(item.observe(\.status, options: [.new]) { [weak self] item, _ in
      let failed = item.status == .failed
      let size = item.presentationSize
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          guard let self else { return }
          if failed {
            self.player.waiting = false
            // A playlist that fails plays its fallback (the original file) from where it was, as the DOM and Android do.
            if let back = self.player.fallback, !self.player.failedOver, back != self.player.url.absoluteString {
              self.player.failedOver = true
              self.reload()
            } else {
              self.player.failed = true
            }
          }
          if size.width > 0 && size.height > 0 { self.player.ratio = Double(size.width / size.height) }
        }
      }
    })
    observers.append(NotificationCenter.default.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.reachedEnd() }
    })
  }

  private func tick(_ time: CMTime) {
    guard let av else { return }
    let seconds = time.seconds
    if seconds.isFinite { player.currentTime = seconds }
    if let item = av.currentItem {
      let length = item.duration.seconds
      if length.isFinite && length > 0 { player.duration = length }
      if let range = item.loadedTimeRanges.last?.timeRangeValue {
        let end = (range.start + range.duration).seconds
        if end.isFinite { player.buffered = end }
      }
      let size = item.presentationSize
      if player.ratio == 0 && size.width > 0 && size.height > 0 { player.ratio = Double(size.width / size.height) }
      if size.height > 0 && player.height != Double(size.height) { player.height = Double(size.height) }
    }
  }

  private func reachedEnd() {
    if player.loops {
      av?.seek(to: .zero)
      av?.rate = player.rate
    } else {
      player.ended += 1
      player.pause()
    }
  }

  func play(rate: Float) {
    guard let av = ensure() else { return }
    av.rate = rate
  }

  func pause() { av?.pause() }

  func seek(_ seconds: Double) {
    guard let av = ensure() else { return }
    av.seek(to: CMTime(seconds: seconds, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
  }

  func muted(_ muted: Bool) { av?.isMuted = muted }

  func rate(_ rate: Float, playing: Bool) { if playing { av?.rate = rate } }

  func reload() {
    guard let av, let url = URL(string: player.source) else { return }
    let at = player.currentTime
    let item = AVPlayerItem(url: url)
    audioGroup = nil
    player.audios = []
    player.audioChoice = -1
    av.replaceCurrentItem(with: item)
    observeItem(item)
    av.seek(to: CMTime(seconds: at, preferredTimescale: 600))
  }
}
#else
/// No engine off Apple platforms: the API stands, nothing plays.
@MainActor
final class VideoEngine {
  init(player: VideoPlayer) {}
  func play(rate: Float) {}
  func pause() {}
  func seek(_ seconds: Double) {}
  func muted(_ muted: Bool) {}
  func rate(_ rate: Float, playing: Bool) {}
  func chooseAudio(_ index: Int) {}
  func reload() {}
}
#endif

#if canImport(AVKit) && canImport(UIKit)
/// The picture: an AVPlayerLayer, fitted as asked; it offers picture in picture where the device has it.
private struct VideoLayerView: UIViewRepresentable {
  let player: VideoPlayer
  let fill: Bool
  let pictureInPicture: Bool
  let startsAutomatically: Bool
  let pip: Binding<AVPictureInPictureController?>

  final class LayerView: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
    var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
  }

  func makeUIView(context: Context) -> LayerView {
    let view = LayerView()
    view.backgroundColor = .clear
    view.playerLayer.player = player.engine.ensure()
    return view
  }

  func updateUIView(_ view: LayerView, context: Context) {
    view.playerLayer.videoGravity = fill ? .resizeAspectFill : .resizeAspect
    if view.playerLayer.player == nil { view.playerLayer.player = player.engine.ensure() }
    if pictureInPicture, AVPictureInPictureController.isPictureInPictureSupported(), pip.wrappedValue == nil {
      pip.wrappedValue = AVPictureInPictureController(playerLayer: view.playerLayer)
    }
    player.pictureInPicture = pip.wrappedValue
    #if os(iOS)
    if #available(iOS 14.2, *) { pip.wrappedValue?.canStartPictureInPictureAutomaticallyFromInline = startsAutomatically }
    #endif
  }
}
#endif

/// The words a video's controls say (`.labels(play: …)`), Bloom's English unless the app gives its own.
public struct VideoLabels: Sendable, Equatable {
  public var play = "Play"
  public var pause = "Pause"
  public var seek = "Playback position"
  public var mute = "Mute"
  public var unmute = "Unmute"
  public var volume = "Volume"
  public var fullscreen = "Full screen"
  public var exitFullscreen = "Exit full screen"
  public var pictureInPicture = "Picture in picture"
  public var exitPictureInPicture = "Exit picture in picture"
  public var playbackSpeed = "Playback speed"
  public var skipBack = "Back 10 seconds"
  public var skipForward = "Forward 10 seconds"
  public var unavailable = "Video unavailable"
  public var retry = "Retry"
  public var settings = "Settings"
  public var captions = "Captions"
  public var captionsOff = "Off"
  public var chapters = "Chapters"
  public var autoplay = "Autoplay"
  public var cast = "Cast"
  public var upNext = "Up next"
  public var cancel = "Cancel"
  public var replay = "Replay"
  public var playNext = "Play now"
  public var quality = "Quality"
  public var qualityAuto = "Auto"
  public var loop = "Loop"
  public var sleepTimer = "Sleep timer"
  public var sleepTimerOff = "Off"
  public var endOfVideo = "End of video"
  public var previous = "Previous"
  public var next = "Next"
  public var audio = "Audio"
  public init() {}
}

/// The rates of the speed menu, slowest first.
let videoPlaybackRates: [Float] = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3]

/// Seconds as a clock: `m:ss` under an hour, `h:mm:ss` from an hour, floored; anything not a finite positive number is `0:00`.
public func formatVideoClock(_ seconds: Double) -> String {
  let total = seconds.isFinite && seconds > 0 ? Int(seconds) : 0
  let h = total / 3600, m = (total % 3600) / 60, s = total % 60
  func two(_ n: Int) -> String { n < 10 ? "0\(n)" : "\(n)" }
  return h > 0 ? "\(h):\(two(m)):\(two(s))" : "\(m):\(two(s))"
}

/// A rate as the menu writes it: `1×`, `1.25×`, `0.5×`.
public func formatVideoRate(_ rate: Float) -> String {
  let whole = rate.rounded() == rate
  var text = whole ? String(Int(rate)) : String(format: "%.2f", Double(rate))
  if !whole { while text.hasSuffix("0") { text.removeLast() } }
  return "\(text)×"
}

// ---- the controls' model: the DOM's `video-controls-model.ts`, rule for rule ----------------------------------------------

/// A chapter of a video (`VideoChapter(title:start:)`, `.chapters([…])`): its title and where it starts, in seconds from the start.
public struct VideoChapter: Sendable, Equatable {
  public let title: String
  public let start: Double
  public init(title: String, start: Double) {
    self.title = title
    self.start = start
  }
}

/// The next video an app offers when this one ends (`VideoUpNext(title:poster:)`, `.upNext(…)`).
/// A caption track of a video (`VideoCaption(url:lang:label:)`, `.captions([…])`): its WebVTT file, its language and its name. iOS
/// keeps them for the player; AVPlayer draws the captions an HLS playlist carries itself, and side-loaded WebVTT is not drawn yet.
public struct VideoCaption: Sendable, Equatable {
  public let url: String
  public let lang: String
  public let label: String?
  public init(url: String, lang: String, label: String? = nil) {
    self.url = url
    self.lang = lang
    self.label = label
  }
}

/// What a video says is playing to the system's media controls (`VideoNowPlaying(title:artist:artwork:from:text:age:)`, `.nowPlaying(…)`):
/// the lock screen and Control Center show it while the video plays, and their play, pause and seek drive it. `from`, `text` and `age`
/// are a TV player's (the row it plays from, the caption's whole text and its age): kept; iOS's controls draw them with tvOS.
public struct VideoNowPlaying: Sendable, Equatable {
  public let title: String
  public let artist: String?
  public let artwork: String?
  public let from: String?
  public let text: String?
  public let age: String?
  public init(
    title: String, artist: String? = nil, artwork: String? = nil, from: String? = nil, text: String? = nil, age: String? = nil
  ) {
    self.title = title
    self.artist = artist
    self.artwork = artwork
    self.from = from
    self.text = text
    self.age = age
  }
}

#if canImport(MediaPlayer) && canImport(UIKit)
/// The system's media controls for the video playing with `.nowPlaying`: one at a time, the last that started.
@MainActor
enum VideoNowPlayingCenter {
  private static weak var holder: VideoPlayer?
  private static var targets: [Any] = []

  static func claim(_ player: VideoPlayer, _ now: VideoNowPlaying) {
    let center = MPRemoteCommandCenter.shared()
    if holder !== player {
      release()
      holder = player
      targets = [
        center.playCommand.addTarget { _ in player.play(); return .success },
        center.pauseCommand.addTarget { _ in player.pause(); return .success },
        center.changePlaybackPositionCommand.addTarget { event in
          guard let e = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
          player.seek(to: e.positionTime)
          return .success
        },
      ]
    }
    var info: [String: Any] = [MPMediaItemPropertyTitle: now.title]
    if let artist = now.artist { info[MPMediaItemPropertyArtist] = artist }
    info[MPMediaItemPropertyPlaybackDuration] = player.duration
    info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = player.currentTime
    info[MPNowPlayingInfoPropertyPlaybackRate] = player.isPlaying ? Double(player.rate) : 0
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }

  static func release(_ player: VideoPlayer? = nil) {
    if let player, holder !== player { return }
    let center = MPRemoteCommandCenter.shared()
    for t in targets {
      center.playCommand.removeTarget(t)
      center.pauseCommand.removeTarget(t)
      center.changePlaybackPositionCommand.removeTarget(t)
    }
    targets = []
    holder = nil
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
  }
}
#endif

/// An app's action in the control bar (`VideoAction(label:icon:count:on:)`, `.playerActions([…])`): its name, its glyph, the count drawn
/// beside it and its state (liked, saved).
public struct VideoAction: Sendable, Equatable {
  public let label: String
  public let icon: Glyph
  public let count: String?
  public let on: Bool
  public init(label: String, icon: Glyph, count: String? = nil, on: Bool = false) {
    self.label = label
    self.icon = icon
    self.count = count
    self.on = on
  }
}

/// A stretch the controls offer to skip (`VideoSkipRange(start:end:label:)`, `.skipRanges([…])`): a film's opening titles, Skip intro.
public struct VideoSkipRange: Sendable, Equatable {
  public let start: Double
  public let end: Double
  public let label: String
  public init(start: Double, end: Double, label: String) {
    self.start = start
    self.end = end
    self.label = label
  }
}

public struct VideoUpNext: Sendable, Equatable {
  public let title: String
  public let poster: String?
  public init(title: String, poster: String? = nil) {
    self.title = title
    self.poster = poster
  }
}

/// How long the countdown to the next video runs, in seconds.
let videoUpNextSeconds = 5.0

/// A chapter placed on the media: from its start to where the next one starts (the last one to the end).
struct PlacedVideoChapter: Equatable {
  let title: String
  let start: Double
  let end: Double
}

/// A segment of the bar: its share of it, and its played and buffered parts (0 to 1 each).
struct VideoBarSegment: Equatable {
  let share: Double
  let played: Double
  let buffered: Double
}

/// Below this width (points) the player is a phone's: the compact toolbar; from the second the compact one has room for the chapter pill.
let videoCompactWidth = 600.0
let videoChapterPillWidth = 360.0

/// The chapters on a media of `duration` seconds: sorted, the first at 0, each to the next one's start, the ones at or past the end dropped.
func placeVideoChapters(_ chapters: [VideoChapter], duration: Double) -> [PlacedVideoChapter] {
  let known = duration.isFinite && duration > 0
  let sorted = chapters
    .filter { $0.start.isFinite && (!known || $0.start < duration) }
    .map { ($0.title, Swift.max(0, $0.start)) }
    .sorted { $0.1 < $1.1 }
  var kept: [(String, Double)] = []
  for c in sorted where kept.last.map({ c.1 > $0.1 }) ?? true { kept.append(c) }
  if !kept.isEmpty { kept[0].1 = 0 }
  return kept.indices.map { i in
    PlacedVideoChapter(title: kept[i].0, start: kept[i].1, end: i + 1 < kept.count ? kept[i + 1].1 : (known ? duration : .infinity))
  }
}

/// The index of the chapter `seconds` falls in (-1 with none).
func videoChapterIndex(_ chapters: [PlacedVideoChapter], at seconds: Double) -> Int {
  if chapters.isEmpty { return -1 }
  var at = 0
  for (i, c) in chapters.enumerated() { if c.start <= seconds { at = i } else { break } }
  return at
}

private func unitInterval(_ v: Double) -> Double { v.isFinite ? Swift.min(1, Swift.max(0, v)) : 0 }

/// The bar's segments: one per chapter, or one across the bar with none.
func videoBarSegments(_ chapters: [PlacedVideoChapter], seconds: Double, buffered: Double, duration: Double) -> [VideoBarSegment] {
  let length = duration.isFinite && duration > 0 ? duration : 0
  let parts = !chapters.isEmpty && length > 0 ? chapters : [PlacedVideoChapter(title: "", start: 0, end: length)]
  return parts.map { c in
    let span = c.end - c.start
    return VideoBarSegment(
      share: length > 0 ? unitInterval(span / length) : 1,
      played: span > 0 ? unitInterval((seconds - c.start) / span) : 0,
      buffered: span > 0 ? unitInterval((buffered - c.start) / span) : 0
    )
  }
}

/// An audio rendition of a stream (an `EXT-X-MEDIA:TYPE=AUDIO`): the name its playlist gives it and its language tag (BCP 47, or empty).
struct VideoAudioOption: Equatable, Sendable {
  let name: String
  let language: String
}

/// The menu's row for a rendition: its name, else its language, else its place ("Audio 2"); the DOM's `audioName`.
func videoAudioName(_ option: VideoAudioOption, index: Int, word: String) -> String {
  let name = option.name.trimmingCharacters(in: .whitespaces)
  if !name.isEmpty { return name }
  let language = option.language.trimmingCharacters(in: .whitespaces)
  return language.isEmpty ? "\(word) \(index + 1)" : language
}

private func videoNormalLanguage(_ tag: String?) -> String {
  (tag ?? "").trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "_", with: "-").lowercased()
}

private func videoPrimaryLanguage(_ tag: String) -> String {
  String(tag.split(separator: "-", omittingEmptySubsequences: false).first ?? "")
}

/// The index of the rendition `wanted` names: its full tag, else the primary subtag (the rendition "en" first, then any "en-…"), in any
/// case; -1 for none. The DOM's `matchAudio` (`video-audio.ts`).
func videoAudioMatch(_ tracks: [VideoAudioOption], _ wanted: String?) -> Int {
  let want = videoNormalLanguage(wanted)
  if want.isEmpty { return -1 }
  let tags = tracks.map { videoNormalLanguage($0.language) }
  if let full = tags.firstIndex(of: want) { return full }
  let primary = videoPrimaryLanguage(want)
  if let bare = tags.firstIndex(of: primary) { return bare }
  return tags.firstIndex { videoPrimaryLanguage($0) == primary } ?? -1
}

/// The rendition to start with: the reader's remembered language, else `preferred` (`.audioLanguage`); -1 leaves the playlist's own
/// default as it is. The DOM's `pickAudio`.
func videoPickAudio(_ tracks: [VideoAudioOption], remembered: String?, preferred: String?) -> Int {
  let own = videoAudioMatch(tracks, remembered)
  return own >= 0 ? own : videoAudioMatch(tracks, preferred)
}

/// The reader's audio language, kept on this device by language (never by position: the next stream lists its own renditions).
enum VideoAudioChoice {
  static let key = "bloom.video.audioLanguage"

  static func remembered() -> String? {
    let saved = UserDefaults.standard.string(forKey: key)
    return saved?.trimmingCharacters(in: .whitespaces).isEmpty == false ? saved : nil
  }

  /// A rendition with no language keeps nothing: there is nothing to find it by.
  static func remember(_ language: String) {
    if language.trimmingCharacters(in: .whitespaces).isEmpty { return }
    UserDefaults.standard.set(language, forKey: key)
  }
}

/// The badge on the settings button for a picture `height` lines tall: `4K`, `HD` or none.
func videoQualityBadge(_ height: Double) -> String? {
  if height >= 2160 { return "4K" }
  if height >= 720 { return "HD" }
  return nil
}

enum VideoPlayerItem: Equatable { case play, mute, volume, time, chapter, autoplay, captions, settings, cast, pictureInPicture, fullscreen }

/// What the platform and the media offer: a control is drawn only for what is really there.
struct VideoPlayerCapabilities {
  var chapters = false
  var autoplay = false
  var captions = false
  var cast = false
  var pictureInPicture = false
  var volumeRail = false
}

/// The toolbar's items for a player `width` points wide, leading first, then the trailing group's.
func videoPlayerItems(width: Double, caps: VideoPlayerCapabilities) -> [VideoPlayerItem] {
  let compact = width < videoCompactWidth
  var items: [VideoPlayerItem] = [.play, .mute]
  if !compact && caps.volumeRail { items.append(.volume) }
  items.append(.time)
  if caps.chapters && (!compact || width >= videoChapterPillWidth) { items.append(.chapter) }
  if !compact {
    if caps.autoplay { items.append(.autoplay) }
    if caps.captions { items.append(.captions) }
  }
  items.append(.settings)
  if !compact {
    if caps.cast { items.append(.cast) }
    if caps.pictureInPicture { items.append(.pictureInPicture) }
  }
  items.append(.fullscreen)
  return items
}

/// What the settings menu holds besides the speed: what the toolbar left out.
func videoSettingsExtras(_ items: [VideoPlayerItem], caps: VideoPlayerCapabilities) -> [VideoPlayerItem] {
  var extras: [VideoPlayerItem] = []
  if caps.autoplay && !items.contains(.autoplay) { extras.append(.autoplay) }
  if caps.pictureInPicture && !items.contains(.pictureInPicture) { extras.append(.pictureInPicture) }
  if caps.cast && !items.contains(.cast) { extras.append(.cast) }
  return extras
}

extension EnvironmentValues {
  @Entry var bloomVideoToolbarFoot: Double? = nil
}

struct BloomVideoUnderToolbar: PreferenceKey {
  static let defaultValue = false
  static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

/// Report only crossings of the toolbar's foot. A kept tab behind the current one cannot suppress its gradient.
private struct VideoToolbarCoverage: ViewModifier {
  @Environment(\.bloomVideoToolbarFoot) private var foot
  @Environment(\.bloomInSight) private var inSight
  @State private var covered = false

  func body(content: Content) -> some View {
    content
      .onGeometryChange(for: Bool.self) { proxy in
        guard let foot, inSight else { return false }
        let frame = proxy.frame(in: .global)
        return frame.minY < foot && frame.maxY > foot
      } action: { covered = $0 }
      .preference(key: BloomVideoUnderToolbar.self, value: covered)
  }
}

/// `Video(player:)`, `Video(url:poster:)`: the picture of a player, with its poster until it plays, fitted by `.videoGravity`
/// (or `.contentFit`); with no height of its own it is the media's shape once the size is known. `.controls(.automatic)` draws
/// Bloom's player over it; `.onTimeUpdate` follows the position and `.onEnded` runs when it plays to its end.
public struct Video: View {
  @State private var owned: VideoPlayer?
  private let given: VideoPlayer?
  private let source: BloomURL?
  var posterURL: BloomURL?
  var fit: Tokens.ContentFit = .cover
  var gravity: Tokens.VideoGravity? = nil
  var controlsMode: Tokens.VideoControls = .hidden
  var native = false
  var allowsPip = true
  var startsPip = false
  /// The picture-in-picture window's previous and next: AVKit gives the window no such buttons, so iOS keeps them for the media controls.
  var previousVideo: (() -> Void)? = nil
  /// Not `nextVideo`: that is the up-next card (`upNext`), and two stored properties of one name did not compile.
  var nextVideoAction: (() -> Void)? = nil
  var isMuted: Bool? = nil
  var isLooping: Bool? = nil
  var plays = false
  var words = VideoLabels()
  var timeUpdate: ((Double) -> Void)? = nil
  var end: (() -> Void)? = nil
  var chapterList: [VideoChapter] = []
  var autoplaySwitch: Binding<Bool>? = nil
  var nextVideo: VideoUpNext? = nil
  var goNext: (() -> Void)? = nil
  var fallbackURL: String? = nil
  var audioTag: String? = nil
  var captionList: [VideoCaption] = []
  var start: Double? = nil
  var now: VideoNowPlaying? = nil
  /// The app draws the captions (`.onCaption`): iOS draws no side-loaded WebVTT yet, so it hears no words (see `VideoCaption`).
  var captionWords: ((String) -> Void)? = nil
  /// The suggestions offered at the end (`.endScreen`) and going to one: kept; iOS's controls draw no end screen yet.
  var endList: [VideoUpNext] = []
  var endAction: ((Int) -> Void)? = nil
  /// The app's actions beside play (`.playerActions`) and pressing one: kept; iOS's controls draw them with tvOS.
  var actionList: [VideoAction] = []
  var actionPressed: ((Int) -> Void)? = nil
  /// What a paused TV player shows under its chrome (`.playerShelf { … }`): kept; iOS's controls draw it with tvOS.
  var shelf: AnyView? = nil
  /// The stretches offered to skip (`.skipRanges`): kept; iOS's controls draw no skip yet (the DOM and Android do).
  var skipList: [VideoSkipRange] = []
  /// The card a TV player's author opens (`.playerAuthorCard { … }`): kept; iOS's controls draw it with tvOS.
  var authorCard: AnyView? = nil

  public init(player: VideoPlayer) {
    given = player
    source = nil
  }

  public init(url: BloomURL, poster: BloomURL? = nil) {
    given = nil
    source = url
    posterURL = poster
  }

  public var body: some View {
    let player = given ?? (owned?.url.absoluteString == source?.absoluteString ? owned : nil) ?? VideoPlayer(url: source!)
    VideoSurface(
      player: player,
      poster: posterURL?.absoluteString,
      fill: gravity.map { $0 == .fill } ?? (fit == .cover || fit == .fill),
      controls: controlsMode == .automatic || native,
      pictureInPicture: allowsPip,
      startsPictureInPicture: startsPip,
      autoplay: plays,
      words: words,
      timeUpdate: timeUpdate,
      end: end,
      chapters: chapterList,
      autoplayNext: autoplaySwitch,
      upNext: nextVideo,
      onAutoplayNext: goNext
    )
    .modifier(VideoToolbarCoverage())
    .onAppear {
      if given == nil && owned == nil { owned = player }
      if let isMuted { player.isMuted = isMuted }
      if let isLooping { player.loops = isLooping }
      if let start, start > 0, player.currentTime == 0, !player.isPlaying { player.seek(to: start) }
      if player.fallback != fallbackURL {
        player.fallback = fallbackURL
        player.failedOver = false
      }
      player.audioLanguage = audioTag
    }
    .onChange(of: audioTag) { _, tag in player.audioLanguage = tag }
    .onChange(of: isMuted) { _, on in if let on { player.isMuted = on } }
    .onChange(of: start) { _, t in if let t, t > 0 { player.seek(to: t) } }
    // Another address (the next video): a player of its own in the same view, so its full screen and controls stay; an autoplaying
    // video, or one that was playing, plays the new one at once.
    .onChange(of: source?.absoluteString) { _, _ in
      guard given == nil, let source else { return }
      let wasPlaying = owned?.isPlaying ?? false
      owned?.pause()
      let next = VideoPlayer(url: source)
      if let isMuted { next.isMuted = isMuted }
      if let isLooping { next.loops = isLooping }
      owned = next
      if plays || wasPlaying { next.play() }
    }
    #if canImport(MediaPlayer) && canImport(UIKit)
    .onChange(of: player.isPlaying) { _, on in
      if let now, on { VideoNowPlayingCenter.claim(player, now) } else if let now { VideoNowPlayingCenter.claim(player, now) }
    }
    // A kept player plays on with its page away: the system's media controls stay its.
    .onDisappear { if !player.isKeptAlive { VideoNowPlayingCenter.release(player) } }
    #endif
    .onDisappear { if given == nil { player.pause() } }
  }

  public func poster(_ url: BloomURL?) -> Video { var v = self; v.posterURL = url; return v }
  /// The original file behind an HLS playlist, played from where it was if the playlist fails.
  public func fallback(_ url: String?) -> Video { var v = self; v.fallbackURL = url; return v }
  /// The language the reader hears by default on a stream with more than one audio rendition (BCP 47): the one they chose last on this
  /// device if the stream has it, else the rendition of this language (its full tag, then its primary subtag), else the stream's default.
  public func audioLanguage(_ language: String?) -> Video { var v = self; v.audioTag = language; return v }
  /// Its side-loaded caption tracks (the DOM and Android draw them; iOS keeps them, see `VideoCaption`).
  public func captions(_ captions: [VideoCaption]) -> Video { var v = self; v.captionList = captions; return v }
  /// Where it starts, in seconds (a link to 1:23); a new value moves it there.
  public func startAt(_ seconds: Double?) -> Video { var v = self; v.start = seconds; return v }
  /// What the system's media controls say plays while this video does.
  public func nowPlaying(_ now: VideoNowPlaying?) -> Video { var v = self; v.now = now; return v }
  /// The app draws the captions: the words of the cue showing, handed over as they change (the DOM and Android; iOS hears none yet).
  public func onCaption(_ action: @escaping (String) -> Void) -> Video { var v = self; v.captionWords = action; return v }
  /// The suggestions offered at the end when no next video counts down (the DOM and Android draw them; iOS keeps them).
  public func endScreen(_ list: [VideoUpNext]) -> Video { var v = self; v.endList = list; return v }
  /// One of the end screen's suggestions pressed, by its place in the list.
  public func onEndScreen(_ action: @escaping (Int) -> Void) -> Video { var v = self; v.endAction = action; return v }

  public func playerActions(_ list: [VideoAction]) -> Video { var v = self; v.actionList = list; return v }

  public func onPlayerAction(_ action: @escaping (Int) -> Void) -> Video { var v = self; v.actionPressed = action; return v }

  public func playerShelf<Content: View>(@ViewBuilder _ content: () -> Content) -> Video {
    var v = self
    v.shelf = AnyView(content())
    return v
  }

  /// The stretches the controls offer to skip while the playhead is in one (the DOM and Android draw the button; iOS keeps them).
  public func skipRanges(_ list: [VideoSkipRange]) -> Video { var v = self; v.skipList = list; return v }
  public func playerAuthorCard<Content: View>(@ViewBuilder _ content: () -> Content) -> Video {
    var v = self
    v.authorCard = AnyView(content())
    return v
  }
  /// A card's preview while a pointer rests on it (`.hoverPreview(delay)`, the web's): kept; a phone has no pointer to rest.
  public func hoverPreview(_ delay: Double) -> Video { self }
  public func contentFit(_ fit: Tokens.ContentFit) -> Video { var v = self; v.fit = fit; return v }
  public func videoGravity(_ gravity: Tokens.VideoGravity) -> Video { var v = self; v.gravity = gravity; return v }
  public func controls(_ mode: Tokens.VideoControls) -> Video { var v = self; v.controlsMode = mode; return v }
  /// The platform's own controls: on iOS they are Bloom's, as on Android.
  public func nativeControls(_ on: Bool = true) -> Video { var v = self; v.native = on; return v }
  public func allowsPictureInPicture(_ on: Bool = true) -> Video { var v = self; v.allowsPip = on; return v }
  /// Floats on its own as the reader leaves the app while it plays (`canStartPictureInPictureAutomaticallyFromInline`).
  public func startsPictureInPictureAutomatically(_ on: Bool = true) -> Video { var v = self; v.startsPip = on; return v }
  public func onPreviousVideo(_ action: @escaping () -> Void) -> Video { var v = self; v.previousVideo = action; return v }
  public func onNextVideo(_ action: @escaping () -> Void) -> Video { var v = self; v.nextVideoAction = action; return v }
  public func muted(_ on: Bool = true) -> Video { var v = self; v.isMuted = on; return v }
  public func loops(_ on: Bool = true) -> Video { var v = self; v.isLooping = on; return v }
  /// Plays while it is on screen and pauses off it (one plays at a time).
  public func autoplay(_ on: Bool = true) -> Video { var v = self; v.plays = on; return v }
  public func onTimeUpdate(_ action: @escaping (Double) -> Void) -> Video { var v = self; v.timeUpdate = action; return v }
  public func onEnded(_ action: @escaping () -> Void) -> Video { var v = self; v.end = action; return v }
  /// The media's chapters: the progress bar's segments and the chapter pill.
  public func chapters(_ chapters: [VideoChapter]) -> Video { var v = self; v.chapterList = chapters; return v }
  /// The controls' autoplay switch, the app's to follow (its next video when this one ends).
  public func autoplayNext(_ on: Binding<Bool>) -> Video { var v = self; v.autoplaySwitch = on; return v }
  /// The next video offered when this one ends with the autoplay switch on: its card and a countdown ring.
  public func upNext(_ next: VideoUpNext?) -> Video { var v = self; v.nextVideo = next; return v }
  /// What runs when the countdown to the next video ends or its play is pressed (the app goes there).
  public func onAutoplayNext(_ action: @escaping () -> Void) -> Video { var v = self; v.goNext = action; return v }
  /// The controls' words; a word left out keeps Bloom's.
  public func labels(
    play: String? = nil, pause: String? = nil, seek: String? = nil, mute: String? = nil, unmute: String? = nil,
    volume: String? = nil, fullscreen: String? = nil, exitFullscreen: String? = nil, pictureInPicture: String? = nil,
    exitPictureInPicture: String? = nil, playbackSpeed: String? = nil, skipBack: String? = nil, skipForward: String? = nil,
    unavailable: String? = nil, retry: String? = nil, settings: String? = nil, captions: String? = nil, captionsOff: String? = nil,
    chapters: String? = nil, autoplay: String? = nil, cast: String? = nil, upNext: String? = nil, cancel: String? = nil,
    replay: String? = nil, playNext: String? = nil, quality: String? = nil, qualityAuto: String? = nil,
    loop: String? = nil, sleepTimer: String? = nil, sleepTimerOff: String? = nil, endOfVideo: String? = nil,
    previous: String? = nil, next: String? = nil, audio: String? = nil
  ) -> Video {
    var v = self
    var w = VideoLabels()
    w.play = play ?? w.play
    w.pause = pause ?? w.pause
    w.seek = seek ?? w.seek
    w.mute = mute ?? w.mute
    w.unmute = unmute ?? w.unmute
    w.volume = volume ?? w.volume
    w.fullscreen = fullscreen ?? w.fullscreen
    w.exitFullscreen = exitFullscreen ?? w.exitFullscreen
    w.pictureInPicture = pictureInPicture ?? w.pictureInPicture
    w.exitPictureInPicture = exitPictureInPicture ?? w.exitPictureInPicture
    w.playbackSpeed = playbackSpeed ?? w.playbackSpeed
    w.skipBack = skipBack ?? w.skipBack
    w.skipForward = skipForward ?? w.skipForward
    w.unavailable = unavailable ?? w.unavailable
    w.retry = retry ?? w.retry
    w.settings = settings ?? w.settings
    w.captions = captions ?? w.captions
    w.captionsOff = captionsOff ?? w.captionsOff
    w.chapters = chapters ?? w.chapters
    w.autoplay = autoplay ?? w.autoplay
    w.cast = cast ?? w.cast
    w.upNext = upNext ?? w.upNext
    w.cancel = cancel ?? w.cancel
    w.replay = replay ?? w.replay
    w.playNext = playNext ?? w.playNext
    w.quality = quality ?? w.quality
    w.qualityAuto = qualityAuto ?? w.qualityAuto
    w.loop = loop ?? w.loop
    w.sleepTimer = sleepTimer ?? w.sleepTimer
    w.sleepTimerOff = sleepTimerOff ?? w.sleepTimerOff
    w.endOfVideo = endOfVideo ?? w.endOfVideo
    w.previous = previous ?? w.previous
    w.audio = audio ?? w.audio
    w.next = next ?? w.next
    v.words = w
    return v
  }
}

/// `.autoplay()` as its view comes on screen: it plays unless the reader paused it with the controls, or it is a kept player
/// (the dock's) paused since it played, which stays paused as its page shows it again (the DOM's rule).
@MainActor func videoAutoplaysOnAppear(_ player: VideoPlayer) -> Bool {
  !player.held && !(player.isKeptAlive && player.played && !player.isPlaying)
}

/// `.autoplay()` as its view leaves (scrolled away, its screen covered by another or by a tab): it pauses, unless it is kept.
@MainActor func videoPausesOnDisappear(_ player: VideoPlayer) -> Bool { !player.isKeptAlive }

/// The picture, its poster, and the layers over it: the controls, or an unavailable video's message.
private struct VideoSurface: View {
  let player: VideoPlayer
  let poster: String?
  let fill: Bool
  let controls: Bool
  let pictureInPicture: Bool
  let startsPictureInPicture: Bool
  let autoplay: Bool
  let words: VideoLabels
  let timeUpdate: ((Double) -> Void)?
  let end: (() -> Void)?
  let chapters: [VideoChapter]
  let autoplayNext: Binding<Bool>?
  let upNext: VideoUpNext?
  let onAutoplayNext: (() -> Void)?
  @State private var fullscreen = false
  /// Whether it has played: from then on the picture is the video's, playing or paused (a pause keeps its frame), never the poster.
  @State private var started = false
  #if canImport(AVKit) && canImport(UIKit)
  @State private var pip: AVPictureInPictureController? = nil
  #endif

  var body: some View {
    ZStack {
      Color.black.opacity(0)
      picture(fill: fill)
      if let poster, !started && !player.isPlaying && player.currentTime == 0 {
        Image(poster).contentFit(fill ? .cover : .contain).allowsHitTesting(false)
      }
      if controls {
        VideoControlsLayer(player: player, words: words, fullscreen: $fullscreen, pip: pipToggle, chapters: chapters, autoplayNext: autoplayNext,
          upNext: upNext, onAutoplayNext: onAutoplayNext)
      } else if player.failed {
        VideoUnavailable(words: words, retry: nil)
      }
    }
    .clipped()
    .onAppear {
      player.autoplayShown = autoplay
      if autoplay && videoAutoplaysOnAppear(player) { player.autoplay() }
    }
    .onDisappear {
      player.autoplayShown = false
      if autoplay && videoPausesOnDisappear(player) { player.pause() }
    }
    .onChange(of: player.currentTime) { _, t in timeUpdate?(t) }
    .onChange(of: player.isPlaying) { _, on in if on { started = true } }
    .onChange(of: player.ended) { _, _ in end?() }
    #if canImport(UIKit)
    .fullScreenCover(isPresented: $fullscreen) {
      ZStack {
        Color.black
        picture(fill: false)
        VideoControlsLayer(player: player, words: words, fullscreen: $fullscreen, pip: pipToggle, chapters: chapters, autoplayNext: autoplayNext,
          upNext: upNext, onAutoplayNext: onAutoplayNext)
      }
      .ignoresSafeArea()
    }
    // In full screen the app's bottom toolbar goes, and comes back as the video leaves it (toolbar-contract.md §10).
    .bloomCoversBottomToolbar(fullscreen)
    #endif
  }

  @ViewBuilder private func picture(fill: Bool) -> some View {
    #if canImport(AVKit) && canImport(UIKit)
    VideoLayerView(player: player, fill: fill, pictureInPicture: pictureInPicture, startsAutomatically: startsPictureInPicture, pip: $pip)
    #else
    Color.black
    #endif
  }

  /// Picture in picture, where the device has it: what the controls' button does (nil: no button).
  private var pipToggle: (() -> Void)? {
    #if canImport(AVKit) && canImport(UIKit)
    guard pictureInPicture, let pip else { return nil }
    return {
      if pip.isPictureInPictureActive { pip.stopPictureInPicture() } else { pip.startPictureInPicture() }
    }
    #else
    return nil
    #endif
  }
}

private let playPoints: [CGFloat] = [8, 4.43, 13.8, 8.215, 13.8, 15.785, 8, 19.57, 13.8, 8.215, 19.6, 12, 19.6, 12, 13.8, 15.785]
private let pausePoints: [CGFloat] = [6, 4, 9, 4, 9, 20, 6, 20, 15, 4, 18, 4, 18, 20, 15, 20]

/// The play glyph turned `progress` of the way into the pause glyph (two four-point shapes each, as on the DOM and Android).
struct PlayPauseShape: Shape {
  var progress: Double
  var animatableData: Double {
    get { progress }
    set { progress = newValue }
  }

  nonisolated func path(in rect: CGRect) -> Path {
    let s = rect.width / 24
    let t = CGFloat(progress)
    var path = Path()
    for shape in 0..<2 {
      for point in 0..<4 {
        let i = (shape * 4 + point) * 2
        let x = playPoints[i] + (pausePoints[i] - playPoints[i]) * t
        let y = playPoints[i + 1] + (pausePoints[i + 1] - playPoints[i + 1]) * t
        let p = CGPoint(x: rect.minX + x * s, y: rect.minY + y * s)
        if point == 0 { path.move(to: p) } else { path.addLine(to: p) }
      }
      path.closeSubpath()
    }
    return path
  }
}

/// Bloom's player over the picture (the DOM's `video-controls.ts`, Android's `VideoControlsLayer`), on Bloom's toolbar islands:
/// round glass buttons and a `ToolbarGroup`.
private struct VideoControlsLayer: View {
  let player: VideoPlayer
  let words: VideoLabels
  @Binding var fullscreen: Bool
  let pip: (() -> Void)?
  let chapters: [VideoChapter]
  let autoplayNext: Binding<Bool>?
  let upNext: VideoUpNext?
  let onAutoplayNext: (() -> Void)?
  @State private var shown = true
  @State private var pendingSide = 0
  @State private var pendingToken = 0
  @State private var cancelled = false
  @State private var touched = 0
  @State private var scrub: Double? = nil
  @State private var hideToken = 0
  @State private var busy = false

  var body: some View {
    SwiftUI.ZStack {
      if player.failed {
        VideoUnavailable(words: words, retry: {
          player.reload()
          player.held = false
          player.play()
        })
      } else {
        // A tap on the picture shows the controls, or hides them when they show (every phone player's); a double tap on a side third
        // skips ten seconds (a tap there waits the double tap's moment; one in the middle never waits).
        GeometryReader { geo in
          Color.black.opacity(0.001)
            .contentShape(Rectangle())
            .onTapGesture(coordinateSpace: .local) { at in tap(at.x, width: geo.size.width) }
        }
        // Bloom's spinner over the middle while it waits for data, after a moment (a quick load never flashes it).
        if busy {
          BloomSpinner(diameter: 44, color: .white).allowsHitTesting(false)
        }
        if upNextShown, let upNext {
          VideoUpNextLayer(next: upNext, words: words, go: { onAutoplayNext?() }, cancel: { cancelled = true })
        } else if shown {
          chrome.transition(.opacity)
        }
      }
    }
    .animation(.easeOut(duration: 0.15), value: shown)
    .onAppear { scheduleHide() }
    .onChange(of: shown) { scheduleHide() }
    .onChange(of: touched) { scheduleHide() }
    .onChange(of: scrub) { scheduleHide() }
    .onChange(of: player.isPlaying) { _, playing in
      if !playing { shown = true }
      scheduleHide()
    }
    .onChange(of: ended) { _, now in if !now { cancelled = false } }
    .task(id: player.waiting && player.isPlaying) {
      guard player.waiting && player.isPlaying else {
        busy = false
        return
      }
      try? await Task.sleep(nanoseconds: 400_000_000)
      if !Task.isCancelled && player.waiting && player.isPlaying { busy = true }
    }
  }


  /// It played to its end (and has not started again): the centre button is the replay.
  private var ended: Bool { !player.isPlaying && player.duration > 0 && player.currentTime >= player.duration - 0.25 }

  /// With the autoplay switch on and a next video offered, the end shows its card and its countdown.
  private var upNextShown: Bool {
    ended && !cancelled && upNext != nil && onAutoplayNext != nil && (autoplayNext?.wrappedValue ?? false)
  }

  private func togglePlay() {
    if player.isPlaying {
      player.held = true
      player.pause()
    } else {
      player.held = false
      player.play()
    }
    touched += 1
  }

  private func tap(_ x: CGFloat, width: CGFloat) {
    let side = x < width / 3 ? -1 : (x > width * 2 / 3 ? 1 : 0)
    pendingToken += 1
    if side == 0 {
      pendingSide = 0
      shown.toggle()
      return
    }
    if pendingSide == side {
      pendingSide = 0
      seek(player.currentTime + Double(side) * 10)
      shown = true
      return
    }
    pendingSide = side
    let token = pendingToken
    Task { @MainActor in
      try? await Task.sleep(nanoseconds: 300_000_000)
      guard token == pendingToken else { return }
      pendingSide = 0
      shown.toggle()
    }
  }

  /// Hides the controls 3 s from now while it plays (a later touch, a scrub or a pause starts the count again or stops it).
  private func scheduleHide() {
    hideToken += 1
    let token = hideToken
    guard shown, player.isPlaying, scrub == nil else { return }
    Task { @MainActor in
      try? await Task.sleep(nanoseconds: 3_000_000_000)
      if token == hideToken, player.isPlaying, scrub == nil { shown = false }
    }
  }

  private var chrome: some View {
    GeometryReader { geo in
      let placed = placeVideoChapters(chapters, duration: player.duration)
      let caps = VideoPlayerCapabilities(
        chapters: !placed.isEmpty, autoplay: autoplayNext != nil, captions: false, cast: videoCastSupported,
        pictureInPicture: pip != nil, volumeRail: false)
      let items = videoPlayerItems(width: Double(geo.size.width), caps: caps)
      let extras = videoSettingsExtras(items, caps: caps)
      let t = scrub ?? player.currentTime
      SwiftUI.VStack(spacing: 8) {
        VideoProgressBar(value: t, max: player.duration, buffered: player.buffered, chapters: placed, label: words.seek) { v in
          scrub = v
        } onCommit: { v in
          scrub = nil
          seek(v)
        }
        .frame(height: 20)
        SwiftUI.HStack(spacing: 8) {
          SwiftUI.HStack(spacing: 8) {
          // Busy (`.loading`): Bloom's spinner in the glyph's place, and no press.
          island(SwiftUI.ZStack {
            if busy {
              BloomSpinner(diameter: 20, color: .white)
            } else {
              PlayPauseShape(progress: player.isPlaying ? 1 : 0).fill(Color.white).frame(width: 20, height: 20)
                .animation(.easeOut(duration: 0.16), value: player.isPlaying)
            }
          }, player.isPlaying ? words.pause : words.play, disabled: busy) { togglePlay() }
          // The sound is the app's (`AudioSession`): the speaker turns it on or off for every video.
          island(Icon(player.isSilent ? .volumeMute : .volumeUp), player.isSilent ? words.unmute : words.mute) {
            AudioSession.shared.toggleMuted()
            if !AudioSession.shared.isMuted { player.isMuted = false }
          }
          ToolbarGroup { ToolbarText("\(formatVideoClock(t)) / \(formatVideoClock(player.duration))") }
            .frame(height: 44)
          let at = videoChapterIndex(placed, at: t)
          if items.contains(.chapter), at >= 0 {
            SwiftUI.Menu {
              ForEach(Array(placed.enumerated()), id: \.offset) { pair in
                SwiftUI.Button {
                  seek(pair.element.start)
                } label: {
                  let row = "\(pair.element.title) · \(formatVideoClock(pair.element.start))"
                  SwiftUI.Text(pair.offset == at ? "\(row) ✓" : row)
                }
              }
            } label: {
              SwiftUI.HStack(spacing: 2) {
                SwiftUI.Text(placed[at].title).font(.system(size: 14, weight: .medium)).lineLimit(1)
                Icon(.arrowRightS)
              }
              .padding(.leading, 12)
              .padding(.trailing, 8)
              .frame(height: 44)
              .bloomGlass()
            }
            .accessibilityLabel("\(words.chapters): \(placed[at].title)")
          }
          }
          // The leading islands take the row's room and give it up first; the group keeps its own at the end.
          .frame(maxWidth: .infinity, alignment: .leading)
          ToolbarGroup {
            if items.contains(.autoplay), let autoplayNext {
              SwiftUI.Toggle("", isOn: autoplayNext).labelsHidden().scaleEffect(0.8).padding(.horizontal, 6)
                .accessibilityLabel(words.autoplay)
            }
            settingsMenu(extras: extras)
            #if canImport(AVKit) && canImport(UIKit)
            if items.contains(.cast) { VideoRoutePicker().frame(width: 44, height: 44).accessibilityLabel(words.cast) }
            #endif
            if items.contains(.pictureInPicture), let pip { tool(.pictureInPicture, words.pictureInPicture, action: pip) }
            tool(fullscreen ? .collapseDiagonal : .expandDiagonalS, fullscreen ? words.exitFullscreen : words.fullscreen) {
              fullscreen.toggle()
            }
          }
          .frame(height: 44)
        }
      }
      .padding(.horizontal, 12)
      .padding(.bottom, 12)
      .frame(width: geo.size.width, height: geo.size.height, alignment: .bottom)
      .background(alignment: .bottom) {
        LinearGradient(colors: [.clear, .black.opacity(0.56)], startPoint: .top, endPoint: .bottom)
          .frame(height: Swift.min(160, geo.size.height * 0.6))
          .allowsHitTesting(false)
      }
      // The centre: the kit's round play button, shown and hidden with the controls; the spinner takes its place while it waits.
      .overlay {
        // The replay, once it has played to its end; nothing stays in the middle at rest or paused.
        if !busy && ended { VideoCenterPlay(player: player, words: words, ended: ended) { touched += 1 } }
      }
    }
    .foregroundStyle(Color.white)
    .bloomColorScope(scheme: .dark)
  }

  private func settingsMenu(extras: [VideoPlayerItem]) -> some View {
    SwiftUI.Menu {
      if extras.contains(.autoplay), let autoplayNext {
        SwiftUI.Toggle(words.autoplay, isOn: autoplayNext)
      }
      if extras.contains(.pictureInPicture), let pip {
        SwiftUI.Button(words.pictureInPicture, action: pip)
      }
      // The audio: a row per rendition of the stream (its own name, else its language), once there are two or more.
      if player.audios.count >= 2 {
        let heard = player.audios.indices.contains(player.audioChoice) ? player.audioChoice : 0
        SwiftUI.Menu("\(words.audio) · \(videoAudioName(player.audios[heard], index: heard, word: words.audio))") {
          ForEach(player.audios.indices, id: \.self) { i in
            SwiftUI.Button {
              player.chooseAudio(i)
              touched += 1
            } label: {
              let name = videoAudioName(player.audios[i], index: i, word: words.audio)
              SwiftUI.Text(i == heard ? "\(name) ✓" : name)
            }
          }
        }
      }
      SwiftUI.Menu("\(words.playbackSpeed) · \(formatVideoRate(player.rate))") {
        ForEach(videoPlaybackRates, id: \.self) { r in
          SwiftUI.Button {
            player.rate = r
            touched += 1
          } label: {
            SwiftUI.Text(r == player.rate ? "\(formatVideoRate(r)) ✓" : formatVideoRate(r))
          }
        }
      }
    } label: {
      Icon(.settings3).frame(width: 44, height: 44).bloomBadge(videoQualityBadge(player.height))
    }
    .accessibilityLabel(words.settings)
  }

  /// A round island of glass: one control alone.
  private func island(_ glyph: some View, _ label: String, disabled: Bool = false, action: @escaping () -> Void) -> some View {
    SwiftUI.Button {
      action()
      touched += 1
    } label: {
      glyph.frame(width: 44, height: 44).bloomGlass()
    }
    .buttonStyle(.plain)
    .disabled(disabled)
    .accessibilityLabel(label)
  }

  /// A segment of the trailing group: its glyph in a 44 square.
  private func tool(_ glyph: Glyph, _ label: String, action: @escaping () -> Void) -> some View {
    SwiftUI.Button {
      action()
      touched += 1
    } label: {
      Icon(glyph).frame(width: 44, height: 44)
    }
    .accessibilityLabel(label)
  }

  private func seek(_ seconds: Double) {
    guard player.duration > 0, seconds.isFinite else { return }
    player.seek(to: min(max(0, seconds), player.duration))
    touched += 1
  }
}

/// The round play button over the middle (`PlayButton`, inverse, large): the text colour's 56 disc, the background's 28 glyph
/// turning between play and pause; it reads the controls' dark palette.
private struct VideoCenterPlay: View {
  let player: VideoPlayer
  let words: VideoLabels
  let ended: Bool
  let touched: () -> Void
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    SwiftUI.Button {
      if player.isPlaying {
        player.held = true
        player.pause()
      } else {
        player.held = false
        player.play()
      }
      touched()
    } label: {
      SwiftUI.ZStack {
        Circle().fill(palette.color(.foreground))
        if ended {
          Icon(.refresh).size(28).bloomForeground(.background)
        } else {
          PlayPauseShape(progress: player.isPlaying ? 1 : 0)
            .fill(palette.color(.background))
            .frame(width: 28, height: 28)
            .animation(.easeOut(duration: 0.16), value: player.isPlaying)
        }
      }
      .frame(width: 56, height: 56)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(ended ? words.replay : player.isPlaying ? words.pause : words.play)
  }
}

/// Up next (the DOM's `.bl-video-upnext`): over the whole picture, 64% black, a column in its middle: "Up next", the next video's card
/// (its poster 16:9, 112 wide, rounded 8, its title on two lines), the countdown ring round a play button (64, the tint filling it over
/// five seconds) and Cancel. At the ring's end, or a press of its play, `go` runs.
private struct VideoUpNextLayer: View {
  let next: VideoUpNext
  let words: VideoLabels
  let go: () -> Void
  let cancel: () -> Void
  @State private var progress = 0.0
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    SwiftUI.ZStack {
      Color.black.opacity(0.64).contentShape(Rectangle()).onTapGesture {}
      SwiftUI.VStack(spacing: 12) {
        SwiftUI.Text(words.upNext).font(.system(size: 13, weight: .medium)).foregroundStyle(palette.color(.foreground).opacity(0.72))
        SwiftUI.HStack(spacing: 12) {
          if let poster = next.poster {
            Image(poster).contentFit(.cover).frame(width: 112, height: 63).clipShape(RoundedRectangle(cornerRadius: 8))
          }
          SwiftUI.Text(next.title).font(.system(size: 15, weight: .semibold)).lineLimit(2)
            .foregroundStyle(palette.color(.foreground))
        }
        .frame(maxWidth: 420)
        SwiftUI.Button(action: go) {
          SwiftUI.ZStack {
            Circle().stroke(palette.color(.foreground).opacity(0.24), lineWidth: 4)
            Circle().trim(from: 0, to: progress).stroke(palette.color(.primary), style: StrokeStyle(lineWidth: 4, lineCap: .round))
              .rotationEffect(.degrees(-90))
            Icon(.playFill).size(28)
          }
          .frame(width: 60, height: 60)
          .padding(2)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(words.playNext): \(next.title)")
        SwiftUI.Button(words.cancel, action: cancel)
          .font(.system(size: 14, weight: .medium))
          .padding(.horizontal, 14)
          .frame(height: 32)
          .bloomGlass()
      }
      .padding(12)
    }
    .bloomColorScope(scheme: .dark)
    .task(id: next) {
      progress = 0
      withAnimation(.linear(duration: videoUpNextSeconds)) { progress = 1 }
      try? await Task.sleep(nanoseconds: UInt64(videoUpNextSeconds * 1_000_000_000))
      if !Task.isCancelled { go() }
    }
  }
}

#if canImport(AVKit) && canImport(UIKit)
/// AirPlay: the system's route picker, the cast of an Apple device.
private struct VideoRoutePicker: UIViewRepresentable {
  func makeUIView(context: Context) -> AVRoutePickerView {
    let view = AVRoutePickerView()
    view.tintColor = .white
    view.prioritizesVideoDevices = true
    return view
  }
  func updateUIView(_ view: AVRoutePickerView, context: Context) {}
}
let videoCastSupported = true
#else
let videoCastSupported = false
#endif

/// The progress bar: a segment per chapter, 2 apart, each a 4 rail (6 while dragged) with its buffered part and its played part in
/// the tint, and a 12 knob in the tint at the playhead. A press moves it and a drag follows the finger; lifting it seeks.
private struct VideoProgressBar: View {
  let value: Double
  let max: Double
  let buffered: Double
  let chapters: [PlacedVideoChapter]
  let label: String
  let onPreview: (Double) -> Void
  let onCommit: (Double) -> Void
  @State private var dragging = false
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    GeometryReader { geo in
      let w = geo.size.width
      let h: CGFloat = dragging ? 6 : 4
      let segments = videoBarSegments(chapters, seconds: value, buffered: buffered, duration: max)
      let room = w - 2 * CGFloat(Swift.max(0, segments.count - 1))
      let f = max > 0 ? CGFloat(Swift.min(Swift.max(value / max, 0), 1)) : 0
      let text = palette.color(.foreground)
      let tint = palette.color(.primary)
      SwiftUI.ZStack(alignment: .leading) {
        SwiftUI.HStack(spacing: 2) {
          ForEach(Array(segments.enumerated()), id: \.offset) { pair in
            let seg = pair.element
            let sw = room * CGFloat(seg.share)
            SwiftUI.ZStack(alignment: .leading) {
              Capsule().fill(text.opacity(0.28))
              Capsule().fill(text.opacity(0.48)).frame(width: sw * CGFloat(seg.buffered))
              Capsule().fill(tint).frame(width: sw * CGFloat(seg.played))
            }
            .frame(width: sw, height: h)
          }
        }
        // Its lane ends 6 past the playhead, so the knob is centred on it.
        Circle().fill(tint).frame(width: 12, height: 12).frame(width: w * f + 6, alignment: .trailing)
      }
      .frame(height: geo.size.height)
      .contentShape(Rectangle())
      .gesture(
        DragGesture(minimumDistance: 0)
          .onChanged { g in
            guard max > 0, w > 0 else { return }
            dragging = true
            onPreview(Double(Swift.min(Swift.max(g.location.x / w, 0), 1)) * max)
          }
          .onEnded { g in
            guard max > 0, w > 0 else { return }
            dragging = false
            onCommit(Double(Swift.min(Swift.max(g.location.x / w, 0), 1)) * max)
          }
      )
    }
    .accessibilityLabel(label)
    .accessibilityValue("\(formatVideoClock(value)) / \(formatVideoClock(max))")
  }
}

/// An unavailable video: 60% black, its words and, under the controls, a retry.
private struct VideoUnavailable: View {
  let words: VideoLabels
  let retry: (() -> Void)?

  var body: some View {
    ZStack {
      Color.black.opacity(0.6)
      VStack(spacing: 12) {
        Text(words.unavailable).font(.system(size: 14)).foregroundStyle(Color.white)
        if let retry {
          Button(words.retry, action: retry)
        }
      }
      .padding(12)
    }
  }
}
#endif
