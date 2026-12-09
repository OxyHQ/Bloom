// `Video` and `VideoPlayer` (the standard library's `Bloom.Video`) on SwiftUI: a player of one video, AVPlayer's shape, and the
// picture of it, with Bloom's player over it under `.controls(.automatic)` — the one the DOM (`video-controls.ts`) and Android
// (`VideoControls.kt`) draw: a scrim over the picture's foot, the speed menu at the top trailing corner, back ten seconds, the
// round play button whose glyph turns between play and pause, forward ten seconds, and at the foot the timeline (the buffered
// part, the fill, a thumb while dragged) over the time, the length, mute, picture in picture and full screen. The controls show
// while it is paused and hide 3 s after it plays; a tap shows or hides them, a double tap on a side third skips ten seconds.
// While it waits for data the play button is Bloom's spinner; a video that fails says so, with a retry.
//
// One video plays at a time: a player that starts pauses the one that played before (the DOM's and Android's pool of one
// decoder). The engine is AVFoundation where there is one; elsewhere (the Linux type-check) the API stands with no engine.
#if canImport(SwiftUI)
import Foundation
import SwiftUI
import Observation
import Bloom
#if canImport(AVFoundation)
import AVFoundation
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
  public var isMuted: Bool = false { didSet { engine.muted(isMuted) } }
  public var loops: Bool = false
  public internal(set) var currentTime: Double = 0
  public internal(set) var duration: Double = 0
  public internal(set) var isPlaying: Bool = false
  /// What the controls draw: the buffered position, waiting for data, a failure, the picture's shape (0 before), the ends reached.
  var buffered: Double = 0
  var waiting: Bool = false
  var failed: Bool = false
  var ratio: Double = 0
  var ended: Int = 0
  var rate: Float = 1 { didSet { engine.rate(rate, playing: isPlaying) } }
  /// Paused by the reader with the controls: autoplay leaves it paused until they play it again.
  var held = false
  @ObservationIgnored lazy var engine = VideoEngine(player: self)
  /// The player that plays now: the one before it pauses as another starts.
  private static weak var current: VideoPlayer?

  public init(url: BloomURL) {
    self.url = url
  }

  /// Starts or resumes playing (from the start when it is at its end), pausing the player that played before.
  public func play() {
    if let other = Self.current, other !== self { other.pause() }
    Self.current = self
    if duration > 0 && currentTime >= duration - 0.25 { seek(to: 0) }
    isPlaying = true
    engine.play(rate: rate)
  }

  /// Pauses, keeping the position.
  public func pause() {
    isPlaying = false
    engine.pause()
  }

  /// Moves to `seconds` from the start.
  public func seek(to seconds: Double) {
    currentTime = max(0, seconds)
    engine.seek(currentTime)
  }

  /// Loads the source again from where it was (a retry after it failed).
  func reload() {
    failed = false
    engine.reload()
  }
}

#if canImport(AVFoundation)
/// The player's AVPlayer, made as it first plays or is drawn, and what it reports back.
@MainActor
final class VideoEngine {
  private unowned let player: VideoPlayer
  private(set) var av: AVPlayer?
  private var observers: [NSObjectProtocol] = []
  private var timeObserver: Any?
  private var keyValue: [NSKeyValueObservation] = []

  init(player: VideoPlayer) { self.player = player }

  /// The AVPlayer, made with its item and its observers the first time it is asked for.
  func ensure() -> AVPlayer? {
    if let av { return av }
    guard let url = URL(string: player.url.absoluteString) else { return nil }
    let av = AVPlayer(url: url)
    av.isMuted = player.isMuted
    self.av = av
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

  private func observeItem(_ item: AVPlayerItem) {
    keyValue.append(item.observe(\.status, options: [.new]) { [weak self] item, _ in
      let failed = item.status == .failed
      let size = item.presentationSize
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          guard let self else { return }
          if failed {
            self.player.failed = true
            self.player.waiting = false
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
    guard let av, let url = URL(string: player.url.absoluteString) else { return }
    let at = player.currentTime
    let item = AVPlayerItem(url: url)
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
  func reload() {}
}
#endif

#if canImport(AVKit) && canImport(UIKit)
/// The picture: an AVPlayerLayer, fitted as asked; it offers picture in picture where the device has it.
private struct VideoLayerView: UIViewRepresentable {
  let player: VideoPlayer
  let fill: Bool
  let pictureInPicture: Bool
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
  var isMuted: Bool? = nil
  var isLooping: Bool? = nil
  var plays = false
  var words = VideoLabels()
  var timeUpdate: ((Double) -> Void)? = nil
  var end: (() -> Void)? = nil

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
    let player = given ?? owned ?? VideoPlayer(url: source!)
    VideoSurface(
      player: player,
      poster: posterURL?.absoluteString,
      fill: gravity.map { $0 == .fill } ?? (fit == .cover || fit == .fill),
      controls: controlsMode == .automatic || native,
      pictureInPicture: allowsPip,
      autoplay: plays,
      words: words,
      timeUpdate: timeUpdate,
      end: end
    )
    .onAppear {
      if given == nil && owned == nil { owned = player }
      if let isMuted { player.isMuted = isMuted }
      if let isLooping { player.loops = isLooping }
    }
    .onChange(of: isMuted) { _, on in if let on { player.isMuted = on } }
    .onDisappear { if given == nil { player.pause() } }
  }

  public func poster(_ url: BloomURL?) -> Video { var v = self; v.posterURL = url; return v }
  public func contentFit(_ fit: Tokens.ContentFit) -> Video { var v = self; v.fit = fit; return v }
  public func videoGravity(_ gravity: Tokens.VideoGravity) -> Video { var v = self; v.gravity = gravity; return v }
  public func controls(_ mode: Tokens.VideoControls) -> Video { var v = self; v.controlsMode = mode; return v }
  /// The platform's own controls: on iOS they are Bloom's, as on Android.
  public func nativeControls(_ on: Bool = true) -> Video { var v = self; v.native = on; return v }
  public func allowsPictureInPicture(_ on: Bool = true) -> Video { var v = self; v.allowsPip = on; return v }
  public func muted(_ on: Bool = true) -> Video { var v = self; v.isMuted = on; return v }
  public func loops(_ on: Bool = true) -> Video { var v = self; v.isLooping = on; return v }
  /// Plays while it is on screen and pauses off it (one plays at a time).
  public func autoplay(_ on: Bool = true) -> Video { var v = self; v.plays = on; return v }
  public func onTimeUpdate(_ action: @escaping (Double) -> Void) -> Video { var v = self; v.timeUpdate = action; return v }
  public func onEnded(_ action: @escaping () -> Void) -> Video { var v = self; v.end = action; return v }
  /// The controls' words; a word left out keeps Bloom's.
  public func labels(
    play: String? = nil, pause: String? = nil, seek: String? = nil, mute: String? = nil, unmute: String? = nil,
    volume: String? = nil, fullscreen: String? = nil, exitFullscreen: String? = nil, pictureInPicture: String? = nil,
    exitPictureInPicture: String? = nil, playbackSpeed: String? = nil, skipBack: String? = nil, skipForward: String? = nil,
    unavailable: String? = nil, retry: String? = nil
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
    v.words = w
    return v
  }
}

/// The picture, its poster, and the layers over it: the controls, or an unavailable video's message.
private struct VideoSurface: View {
  let player: VideoPlayer
  let poster: String?
  let fill: Bool
  let controls: Bool
  let pictureInPicture: Bool
  let autoplay: Bool
  let words: VideoLabels
  let timeUpdate: ((Double) -> Void)?
  let end: (() -> Void)?
  @State private var fullscreen = false
  #if canImport(AVKit) && canImport(UIKit)
  @State private var pip: AVPictureInPictureController? = nil
  #endif

  var body: some View {
    ZStack {
      Color.black.opacity(0)
      picture(fill: fill)
      if let poster, !player.isPlaying && player.currentTime == 0 {
        Image(poster).contentFit(fill ? .cover : .contain).allowsHitTesting(false)
      }
      if controls {
        VideoControlsLayer(player: player, words: words, fullscreen: $fullscreen, pip: pipToggle)
      } else if player.failed {
        VideoUnavailable(words: words, retry: nil)
      }
    }
    .clipped()
    .onAppear { if autoplay && !player.held { player.play() } }
    .onDisappear { if autoplay { player.pause() } }
    .onChange(of: player.currentTime) { _, t in timeUpdate?(t) }
    .onChange(of: player.ended) { _, _ in end?() }
    #if canImport(UIKit)
    .fullScreenCover(isPresented: $fullscreen) {
      ZStack {
        Color.black
        picture(fill: false)
        VideoControlsLayer(player: player, words: words, fullscreen: $fullscreen, pip: pipToggle)
      }
      .ignoresSafeArea()
    }
    #endif
  }

  @ViewBuilder private func picture(fill: Bool) -> some View {
    #if canImport(AVKit) && canImport(UIKit)
    VideoLayerView(player: player, fill: fill, pictureInPicture: pictureInPicture, pip: $pip)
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

/// Bloom's player over the picture (the DOM's `video-controls.ts`, Android's `VideoControlsLayer`).
private struct VideoControlsLayer: View {
  let player: VideoPlayer
  let words: VideoLabels
  @Binding var fullscreen: Bool
  let pip: (() -> Void)?
  @State private var shown = true
  @State private var touched = 0
  @State private var scrub: Double? = nil
  @State private var hideToken = 0
  @Environment(\.bloomPalette) private var palette

  private static let skipFill = Color(red: 15 / 255, green: 18 / 255, blue: 24 / 255).opacity(0.68)
  private static let speedFill = Color(red: 15 / 255, green: 18 / 255, blue: 24 / 255).opacity(0.8)

  var body: some View {
    ZStack {
      if player.failed {
        VideoUnavailable(words: words, retry: {
          player.reload()
          player.held = false
          player.play()
        })
      } else {
        Color.black.opacity(0.001)
          .onTapGesture(count: 2) { shown = true }
          .onTapGesture { shown.toggle() }
        if !shown && player.waiting && player.isPlaying {
          BloomSpinner(diameter: 44, color: .white).allowsHitTesting(false)
        }
        if shown { chrome.transition(.opacity) }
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
    VStack(spacing: 0) {
      speedMenu
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
      HStack(spacing: 17) {
        skipButton(.replay10, words.skipBack) { skip(-10) }
        playButton
        skipButton(.forward10, words.skipForward) { skip(10) }
      }
      VStack(spacing: 0) {
        VideoTimeline(value: scrub ?? player.currentTime, max: player.duration, buffered: player.buffered, label: words.seek) { v in
          scrub = v
        } onCommit: { v in
          scrub = nil
          seek(v)
        }
        .frame(height: 23)
        .padding(.horizontal, 7)
        HStack(spacing: 3) {
          HStack(spacing: 3) {
            time(formatVideoClock(scrub ?? player.currentTime))
            time("/ \(formatVideoClock(player.duration))")
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          tool(player.isMuted ? .volumeMute : .volumeUp, player.isMuted ? words.unmute : words.mute) { player.isMuted.toggle() }
          if let pip { tool(.pictureInPicture, words.pictureInPicture, action: pip) }
          tool(fullscreen ? .collapseDiagonal : .expandDiagonalS, fullscreen ? words.exitFullscreen : words.fullscreen) {
            fullscreen.toggle()
          }
        }
      }
      .padding(.horizontal, 12)
      .padding(.bottom, 8)
      .frame(maxHeight: .infinity, alignment: .bottom)
    }
    .background(
      LinearGradient(
        stops: [.init(color: .clear, location: 0), .init(color: .clear, location: 0.52), .init(color: .black.opacity(0.82), location: 1)],
        startPoint: .top, endPoint: .bottom)
    )
    .background(Color.black.opacity(0.12))
    .foregroundStyle(Color.white)
    .bloomColorScope(scheme: .dark)
  }

  private var speedMenu: some View {
    Menu {
      ForEach(videoPlaybackRates, id: \.self) { r in
        Button {
          player.rate = r
          touched += 1
        } label: {
          Text(r == player.rate ? "\(formatVideoRate(r)) ✓" : formatVideoRate(r))
        }
      }
    } label: {
      time(formatVideoRate(player.rate))
        .padding(.horizontal, 7)
        .padding(.vertical, 6)
        .background(Self.speedFill, in: Capsule())
    }
    .accessibilityLabel("\(words.playbackSpeed), \(formatVideoRate(player.rate))")
  }

  private var playButton: some View {
    Button {
      if player.isPlaying {
        player.held = true
        player.pause()
      } else {
        player.held = false
        player.play()
      }
      touched += 1
    } label: {
      ZStack {
        Circle().fill(palette.color(.foreground))
        if player.waiting && player.isPlaying {
          BloomSpinner(diameter: 28, color: palette.color(.background))
        } else {
          PlayPauseShape(progress: player.isPlaying ? 1 : 0)
            .fill(palette.color(.background))
            .frame(width: 28, height: 28)
            .animation(.easeOut(duration: 0.16), value: player.isPlaying)
        }
      }
      .frame(width: 56, height: 56)
    }
    .accessibilityLabel(player.isPlaying ? words.pause : words.play)
  }

  private func skipButton(_ glyph: Glyph, _ label: String, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Icon(glyph).size(.lg).padding(10).background(Self.skipFill, in: Circle())
    }
    .accessibilityLabel(label)
  }

  private func tool(_ glyph: Glyph, _ label: String, action: @escaping () -> Void) -> some View {
    Button {
      action()
      touched += 1
    } label: {
      Icon(glyph).size(.md).padding(4)
    }
    .accessibilityLabel(label)
  }

  private func time(_ text: String) -> some View {
    Text(text)
      .font(.system(size: 12, weight: .medium).monospacedDigit())
      .foregroundStyle(Color.white)
      .frame(minWidth: 36)
  }

  private func seek(_ seconds: Double) {
    guard player.duration > 0, seconds.isFinite else { return }
    player.seek(to: min(max(0, seconds), player.duration))
    touched += 1
  }

  private func skip(_ by: Double) {
    seek(player.currentTime + by)
    shown = true
  }
}

/// The scrubber: a 4 rail centred in its height, the buffered part and the fill (the text colour, the accent while dragged), a
/// 12 thumb while dragged. A press moves it and a drag follows the finger; lifting it seeks. Adjustable to VoiceOver (ten seconds a step).
private struct VideoTimeline: View {
  let value: Double
  let max: Double
  let buffered: Double
  let label: String
  let onPreview: (Double) -> Void
  let onCommit: (Double) -> Void
  @State private var dragging = false
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    GeometryReader { geo in
      let w = geo.size.width
      let f = max > 0 ? CGFloat(Swift.min(Swift.max(value / max, 0), 1)) : 0
      let b = max > 0 ? CGFloat(Swift.min(Swift.max(buffered / max, 0), 1)) : 0
      let text = palette.color(.foreground)
      ZStack(alignment: .leading) {
        Capsule().fill(text.opacity(0.24)).frame(height: 4)
        Capsule().fill(text.opacity(0.44)).frame(width: w * b, height: 4)
        Capsule().fill(dragging ? palette.color(.accent) : text).frame(width: w * f, height: 4)
        if dragging {
          // Its lane ends 6 past the fill, so the thumb is centred on the fill's end.
          Circle().fill(text).frame(width: 12, height: 12).frame(width: w * f + 6, alignment: .trailing)
        }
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
