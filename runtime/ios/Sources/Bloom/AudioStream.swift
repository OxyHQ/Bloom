// Bloom (media): AudioStream.bloom on iOS, the microphone and the speaker as live PCM16 streams, as Android's `AudioStreamExterns.kt` and
// the web's worklets do (`runtime/web/src/audio-stream.ts`, the contract this file keeps). Its buffers are `AudioStreamBuffers.swift`'s,
// the same rules as Android's `PcmStream.kt`.
//
// - One `AVAudioEngine` holds both ways, under AVAudioSession's `playAndRecord` category in the `voiceChat` mode (Bluetooth headsets
//   allowed), with the input's voice processing on (`setVoiceProcessingEnabled(true)`: echo cancellation, noise suppression and gain
//   control), so the speaker's own sound is not sent back.
// - The microphone: a tap on the input node at the device's rate, its first channel cut into frames of `frameMs` at the stream's rate
//   (`PcmFramer`, resampled). Each frame reaches `onFrame` on the tap's thread, never while the input is muted or the stream interrupted.
// - The speaker: an `AVAudioSourceNode` at the stream's rate, which the engine pulls from the jitter buffer (`PcmPlaybackQueue`: a
//   burst waits for `prebufferMs`, or 100 ms of quiet; a flush drops everything and says how much of the item was heard, less what the
//   device still holds: its output latency and one I/O buffer).
// - The audio session (ADR 0017): while it runs the stream holds the session (others' sound pauses). A phone call or another app's call
//   interrupts it (`interruptionNotification`): the stream is `interrupted`, its frames held back and the speaker silent, nothing lost,
//   and it runs again by itself when the interruption ends. A headset or a Bluetooth device wins over `route`; else the loudspeaker
//   (`overrideOutputAudioPort(.speaker)`) or the earpiece (the voice-chat mode's own receiver). `activeRoute` follows each route change.
//   iOS tells an app of no short sound over it (Android's duck): a notification's sound mixes with the call.
// - `stop` (the program, its task's signal, or the media services going away) removes the tap, stops the engine, turns voice processing
//   off and gives the session back as it was (its category, mode and options), telling the others they may play again.
//
// The state, the levels and the playback's events reach the program on the main thread.
import Foundation
import Observation

#if canImport(AVFAudio) && os(iOS)
import AVFAudio
#endif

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

/// Why a stream ended: the program's own stop, or one nobody asked for.
public enum AudioStreamStopReason: String, Sendable, Hashable {
  /// The program stopped it (`stop()`), or the task it was started in left.
  case requested
  /// The microphone or the speaker went away: unplugged, its permission revoked, the audio system reset.
  case routeLost
  /// Another call took the audio for good (a phone call answered over it). A sound that takes it for a while only interrupts it.
  case interrupted
  /// The audio system failed while it ran.
  case failed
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

/// Runs `work` on the main thread: now when already there.
private func audioStreamOnMain(_ work: @escaping @Sendable () -> Void) {
  if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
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
  /// Whether the call's sound is silenced (`setOutputMuted`).
  public private(set) var isOutputMuted: Bool = false
  /// Why the stream ended, once it has; none before.
  public private(set) var stopReason: AudioStreamStopReason? = nil
  @ObservationIgnored private let onFrame: ([Int]) -> Void
  @ObservationIgnored private let onPlaybackStarted: (String) -> Void
  @ObservationIgnored private let onPlaybackIdle: () -> Void
  @ObservationIgnored private let onStopped: (AudioStreamStopReason) -> Void
  #if canImport(AVFAudio) && os(iOS)
  @ObservationIgnored private var engine: AudioStreamEngine?
  #endif

  /// `onFrame` hears each frame of the microphone while the stream runs (on the capture's thread).
  public init(
    sampleRate: Int = 24000,
    frameMs: Int = 40,
    prebufferMs: Int = 80,
    route: AudioStreamRoute = .speaker,
    onFrame: @escaping ([Int]) -> Void,
    onPlaybackStarted: @escaping (String) -> Void = { _ in },
    onPlaybackIdle: @escaping () -> Void = {},
    onStopped: @escaping (AudioStreamStopReason) -> Void = { _ in }
  ) {
    self.sampleRate = sampleRate
    self.frameMs = frameMs
    self.prebufferMs = prebufferMs
    self.route = route
    self.onFrame = onFrame
    self.onPlaybackStarted = onPlaybackStarted
    self.onPlaybackIdle = onPlaybackIdle
    self.onStopped = onStopped
  }

  /// Asks for the microphone's permission when it can be asked, then opens the microphone and the speaker. A stream starts once;
  /// `cancellation` (`Task.signal`) stops it when the task leaves.
  public func start(cancellation: TaskSignal? = nil) async -> AudioStreamStart {
    if state != .idle { return .unavailable }
    let answer = await Permissions.request(.microphone)
    if answer == .blocked { return .blocked }
    if answer != .granted { return .denied }
    #if canImport(AVFAudio) && os(iOS)
    return await MainActor.run { self.open(cancellation) }
    #else
    // No live audio on this platform (the runtime's tests on Linux and macOS).
    _ = cancellation
    stop()
    return .unavailable
    #endif
  }

  #if canImport(AVFAudio) && os(iOS)
  /// Opens the engine (main thread).
  private func open(_ cancellation: TaskSignal?) -> AudioStreamStart {
    guard engine == nil, state == .idle else { return .unavailable }
    let made = AudioStreamEngine(
      sampleRate: sampleRate, frameMs: frameMs, prebufferMs: prebufferMs, route: route, onFrame: onFrame,
      onState: { [weak self] state in self?.changed(state) },
      onStopped: { [weak self] reason in self?.stoppedFor(reason) },
      onLevels: { [weak self] input, output in self?.measured(input, output) },
      onPlayback: { [weak self] event, item in self?.played(event, item) },
      onRoute: { [weak self] output in self?.routed(output) })
    engine = made
    made.inputMuted = isInputMuted
    made.outputMuted = isOutputMuted
    do {
      try made.start()
    } catch {
      made.stop()
      return .unavailable
    }
    if let cancellation {
      _ = cancellation.onCancel { [weak self] in
        guard let stream = self else { return }
        audioStreamOnMain { stream.stop() }
      }
    }
    return state == .stopped ? .unavailable : .started
  }
  #endif

  /// Queues `pcm` (PCM16 little-endian bytes) behind what is queued, as part of `item`. Nothing plays before `start` or after `stop`.
  public func play(_ pcm: [Int], item: String = "") {
    #if canImport(AVFAudio) && os(iOS)
    engine?.play(pcm, item: item)
    #else
    _ = (pcm, item)
    #endif
  }

  /// Barge-in: everything queued is dropped and the speaker is silent at once. Gives how much of the item playing was heard; none
  /// when nothing was playing.
  public func interrupt() async -> PlaybackPosition? {
    #if canImport(AVFAudio) && os(iOS)
    guard let engine else { return nil }
    let heard = engine.flush()
    await MainActor.run {
      self.playingItem = nil
      self.outputLevel = 0
    }
    return heard.map { PlaybackPosition(item: $0.itemId, playedMs: $0.playedMs) }
    #else
    return nil
    #endif
  }

  /// Holds the microphone's frames back (`true`) or sends them again; the microphone stays open, so it is instant.
  public func setInputMuted(_ muted: Bool) {
    isInputMuted = muted
    #if canImport(AVFAudio) && os(iOS)
    engine?.inputMuted = muted
    #endif
  }

  /// Silences the call's sound (`true`) or gives it back; what is queued goes on playing silently, so it is instant and a barge-in
  /// still says how much was heard. `outputLevel` is 0 while it is muted.
  public func setOutputMuted(_ muted: Bool) {
    isOutputMuted = muted
    if muted { outputLevel = 0 }
    #if canImport(AVFAudio) && os(iOS)
    engine?.outputMuted = muted
    #endif
  }

  /// The speaker or the earpiece when no headset or Bluetooth device is connected, now or once it starts; `activeRoute` follows.
  public func setRoute(_ route: AudioStreamRoute) {
    self.route = route
    #if canImport(AVFAudio) && os(iOS)
    if let engine { audioStreamOnMain { engine.setRoute(route) } }
    #endif
  }

  /// Closes the microphone and the speaker and lets the sound go; `state` is `.stopped`. Safe to call more than once.
  public func stop() {
    #if canImport(AVFAudio) && os(iOS)
    if let engine {
      audioStreamOnMain { engine.stop() }
      return
    }
    #endif
    if state != .stopped {
      stoppedFor(.requested)
      state = .stopped
      inputLevel = 0
      outputLevel = 0
      playingItem = nil
      activeRoute = nil
    }
  }

  func changed(_ next: AudioStreamState) {
    if next != state { state = next }
    if next == .stopped { activeRoute = nil }
    if next == .stopped || next == .interrupted {
      inputLevel = 0
      outputLevel = 0
    }
  }

  /// The runtime says why the stream ends, just before it says `.stopped`: once.
  func stoppedFor(_ reason: AudioStreamStopReason) {
    if stopReason != nil { return }
    stopReason = reason
    onStopped(reason)
  }

  func routed(_ output: AudioStreamOutput) {
    if output != activeRoute { activeRoute = output }
  }

  func measured(_ input: Double, _ output: Double) {
    if input != inputLevel { inputLevel = input }
    let heard = isOutputMuted ? 0 : output
    if heard != outputLevel { outputLevel = heard }
  }

  func played(_ event: String, _ item: String) {
    if event == "started" {
      playingItem = item
      onPlaybackStarted(item)
    } else {
      playingItem = nil
      outputLevel = 0
      onPlaybackIdle()
    }
  }
}

extension AudioStream {
  /// How many streams hold the audio session now.
  private static let holders = Locked(0)

  /// Whether a stream holds the audio session now: the app's media session (BloomUI's `AudioSession`) leaves the category alone until
  /// the last one lets it go, so a mute pressed during a call does not take the call's category away.
  public static var holdsSession: Bool { holders.withLock { $0 > 0 } }

  /// Posted when the last stream lets the session go: the app's media session applies its own choice again.
  public static let sessionReleased = Notification.Name("BloomAudioStreamSessionReleased")

  static func holdSession() { holders.withLock { $0 += 1 } }

  static func releaseSession() {
    let left = holders.withLock { count -> Int in
      count = max(0, count - 1)
      return count
    }
    if left == 0 { NotificationCenter.default.post(name: sessionReleased, object: nil) }
  }
}

#if canImport(AVFAudio) && os(iOS)
/// A burst plays anyway once nothing more has come for this long.
private let audioStreamIdleMs = 100

/// The engine of one stream. Its methods but `play`, `flush` and `inputMuted` run on the main thread; the tap and the source node run on
/// Core Audio's threads and read only what is behind `flags` and the queue's own lock.
final class AudioStreamEngine: @unchecked Sendable {
  /// What the audio threads read: whether frames go out, the input's mute, the speaker's level.
  private struct Flags {
    var live = false
    /// The call's sound silenced: the queue plays on, its samples written as silence.
    var outputMuted = false
    /// Running or interrupted: what `play` queues is kept.
    var accepting = false
    var inputMuted = false
    var outputLevel = 0.0
  }

  let sampleRate: Int
  let frameSamples: Int
  let queue: PcmPlaybackQueue
  private var route: AudioStreamRoute
  private let onFrame: ([Int]) -> Void
  private let onState: (AudioStreamState) -> Void
  private let onStopped: (AudioStreamStopReason) -> Void
  private let onLevels: (Double, Double) -> Void
  private let onPlayback: (String, String) -> Void
  private let onRoute: (AudioStreamOutput) -> Void
  private let flags = Locked(Flags())
  private let engine = AVAudioEngine()
  private var source: AVAudioSourceNode?
  private var tapped = false
  private var voiceProcessing = false
  private var observers: [NSObjectProtocol] = []
  private var saved: (category: AVAudioSession.Category, mode: AVAudioSession.Mode, options: AVAudioSession.CategoryOptions)?
  private var activated = false
  /// The session is held (`AudioStream.holdSession`) until `stop`.
  private var holding = false
  private var interrupted = false
  private var override: AVAudioSession.PortOverride?
  private var output: AudioStreamOutput?
  /// `idle`, `starting`, `running`, `interrupted` or `stopped` (told once, last). Main thread.
  private(set) var state: AudioStreamState = .idle

  init(
    sampleRate: Int, frameMs: Int, prebufferMs: Int, route: AudioStreamRoute, onFrame: @escaping ([Int]) -> Void,
    onState: @escaping (AudioStreamState) -> Void, onStopped: @escaping (AudioStreamStopReason) -> Void, onLevels: @escaping (Double, Double) -> Void,
    onPlayback: @escaping (String, String) -> Void, onRoute: @escaping (AudioStreamOutput) -> Void
  ) {
    let rate = min(48000, max(8000, sampleRate))
    self.sampleRate = rate
    self.frameSamples = max(1, rate * frameMs / 1000)
    self.queue = PcmPlaybackQueue(streamRate: rate, prebufferMs: max(0, prebufferMs), idleMs: audioStreamIdleMs) {
      Int(ProcessInfo.processInfo.systemUptime * 1000)
    }
    self.route = route
    self.onFrame = onFrame
    self.onState = onState
    self.onStopped = onStopped
    self.onLevels = onLevels
    self.onPlayback = onPlayback
    self.onRoute = onRoute
  }

  var inputMuted: Bool {
    get { flags.withLock { $0.inputMuted } }
    set { flags.withLock { $0.inputMuted = newValue } }
  }

  var outputMuted: Bool {
    get { flags.withLock { $0.outputMuted } }
    set { flags.withLock { $0.outputMuted = newValue } }
  }

  private func tell(_ next: AudioStreamState) {
    if state == next || state == .stopped { return }
    state = next
    flags.withLock {
      $0.live = next == .running
      $0.accepting = next == .running || next == .interrupted
      if next != .running { $0.outputLevel = 0 }
    }
    onState(next)
  }

  /// Running or interrupted, as the session says. Main thread.
  private func settle() {
    if state != .running && state != .interrupted { return }
    queue.held = interrupted
    tell(interrupted ? .interrupted : .running)
  }

  /// Opens the session, the microphone and the speaker (main thread); throws when any cannot be opened.
  func start() throws {
    guard state == .idle else { throw AudioStreamError.startedBefore }
    tell(.starting)
    let session = AVAudioSession.sharedInstance()
    saved = (session.category, session.mode, session.categoryOptions)
    AudioStream.holdSession()
    holding = true
    try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth])
    try? session.setPreferredIOBufferDuration(0.01)
    try session.setActive(true)
    activated = true

    let input = engine.inputNode
    try input.setVoiceProcessingEnabled(true)
    voiceProcessing = true
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { throw AudioStreamError.noMicrophone }
    let framer = PcmFramer(deviceRate: Int(format.sampleRate.rounded()), streamRate: sampleRate, frameSamples: frameSamples) {
      [weak self] frame in self?.framed(frame)
    }
    input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(max(256, format.sampleRate / 50)), format: format) {
      @Sendable buffer, _ in
      guard let channel = buffer.floatChannelData?[0] else { return }
      let count = Int(buffer.frameLength)
      var samples = [Int16](repeating: 0, count: count)
      for i in 0..<count { samples[i] = Pcm16.sample(channel[i]) }
      framer.write(samples, count: count)
    }
    tapped = true

    guard let speaker = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: Double(sampleRate), channels: 1, interleaved: false)
    else { throw AudioStreamError.noSpeaker }
    let queue = self.queue
    let flags = self.flags
    let scratch = AudioStreamScratch()
    let node = AVAudioSourceNode(format: speaker) { [weak self] _, _, frameCount, list -> OSStatus in
      let n = Int(frameCount)
      if scratch.samples.count < n { scratch.samples = [Int16](repeating: 0, count: n) }
      let events = queue.read(&scratch.samples, count: n)
      let muted = flags.withLock { $0.outputMuted }
      for buffer in UnsafeMutableAudioBufferListPointer(list) {
        guard let data = buffer.mData?.assumingMemoryBound(to: Float.self) else { continue }
        for i in 0..<n { data[i] = muted ? 0 : Float(scratch.samples[i]) / 32768 }
      }
      let level = queue.playing == nil || events.contains(.idle) ? 0 : Pcm16.level(scratch.samples, count: n)
      flags.withLock { $0.outputLevel = level }
      if !events.isEmpty, let engine = self { DispatchQueue.main.async { engine.playback(events) } }
      return noErr
    }
    engine.attach(node)
    engine.connect(node, to: engine.mainMixerNode, format: speaker)
    source = node

    observe(session)
    applyRoute()
    engine.prepare()
    try engine.start()
    tell(.running)
    settle()
  }

  /// A frame of the microphone (the tap's thread).
  private func framed(_ frame: [Int16]) {
    let (live, muted, output) = flags.withLock { ($0.live, $0.inputMuted, $0.outputLevel) }
    let sending = live && !muted
    let input = sending ? Pcm16.level(frame) : 0
    if sending { onFrame(Pcm16.toBytes(frame)) }
    DispatchQueue.main.async { [weak self] in
      guard let self, self.state != .stopped else { return }
      self.onLevels(input, output)
    }
  }

  /// The speaker's events, in order (main thread).
  private func playback(_ events: [PcmPlaybackQueue.Event]) {
    guard state != .stopped else { return }
    for event in events {
      switch event {
      case .started(let item): onPlayback("started", item)
      case .idle: onPlayback("idle", "")
      }
    }
  }

  private func observe(_ session: AVAudioSession) {
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: .main) { [weak self] note in
        let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        let began = raw.flatMap(AVAudioSession.InterruptionType.init(rawValue:)) == .began
        let options = AVAudioSession.InterruptionOptions(rawValue: note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
        self?.interruption(began: began, resumes: options.contains(.shouldResume))
      })
    observers.append(
      center.addObserver(forName: AVAudioSession.routeChangeNotification, object: session, queue: .main) { [weak self] note in
        let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
        let gone = raw.flatMap(AVAudioSession.RouteChangeReason.init(rawValue:)) == .oldDeviceUnavailable
        // The device went away and nothing is left to hear or play through: the stream is over.
        if gone, AVAudioSession.sharedInstance().currentRoute.inputs.isEmpty
          || AVAudioSession.sharedInstance().currentRoute.outputs.isEmpty
        {
          self?.stop(.routeLost)
          return
        }
        self?.applyRoute()
      })
    observers.append(
      center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: session, queue: .main) {
        [weak self] _ in
        // The microphone went away with the media services: the stream is over.
        self?.stop(.routeLost)
      })
    observers.append(
      center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
        self?.restart()
      })
  }

  /// Another sound took the session (a phone call, another app's call): interrupted until it ends, then running again; one that ends
  /// without letting the stream resume (a call answered over it) took the audio for good, and the stream is over (main thread).
  private func interruption(began: Bool, resumes: Bool) {
    guard state == .running || state == .interrupted else { return }
    if began {
      interrupted = true
      settle()
      return
    }
    guard resumes else { return stop(.interrupted) }
    try? AVAudioSession.sharedInstance().setActive(true)
    interrupted = false
    restart()
    settle()
  }

  /// The engine again after the system stopped it (an interruption, a new device's format); a stream that cannot run is over.
  private func restart() {
    guard state == .running || state == .interrupted, !engine.isRunning, !interrupted else { return }
    do {
      engine.prepare()
      try engine.start()
    } catch {
      stop(.failed)
    }
  }

  /// A headset or a Bluetooth device when one is connected, else the loudspeaker or the earpiece, as `route` says; the program hears
  /// where the sound comes out each time it changes (main thread).
  func applyRoute() {
    guard state != .stopped else { return }
    let session = AVAudioSession.sharedInstance()
    let external = session.currentRoute.outputs.contains { [.headset, .bluetooth].contains(audioStreamOutput(of: $0.portType)) }
    let wanted: AVAudioSession.PortOverride = !external && route == .speaker ? .speaker : .none
    if wanted != override {
      override = wanted
      try? session.overrideOutputAudioPort(wanted)
    }
    let fallback: AudioStreamOutput = route == .earpiece ? .earpiece : .speaker
    let now = session.currentRoute.outputs.first.map { audioStreamOutput(of: $0.portType) } ?? fallback
    if now == output { return }
    output = now
    onRoute(now)
  }

  func setRoute(_ next: AudioStreamRoute) {
    route = next
    applyRoute()
  }

  func play(_ pcm: [Int], item: String) {
    guard flags.withLock({ $0.accepting }) else { return }
    queue.offer(item, Pcm16.fromBytes(pcm))
  }

  /// Barge-in: the queue dropped at once; how much of the item playing was heard, less what the device still holds.
  func flush() -> PcmHeard? {
    let session = AVAudioSession.sharedInstance()
    let unheard = Int(((session.outputLatency + session.ioBufferDuration) * Double(sampleRate)).rounded())
    let heard = queue.flush(unheardSamples: unheard)
    flags.withLock { $0.outputLevel = 0 }
    return heard
  }

  /// Gives everything back; `stopped`, told once and last, after why (`reason`, `.requested` for the program's own). Safe to call more
  /// than once (main thread).
  func stop(_ reason: AudioStreamStopReason = .requested) {
    if state == .stopped { return }
    let was = state
    state = .stopped
    flags.withLock {
      $0.live = false
      $0.accepting = false
      $0.outputLevel = 0
    }
    queue.held = true
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    observers.removeAll()
    if tapped {
      engine.inputNode.removeTap(onBus: 0)
      tapped = false
    }
    engine.stop()
    if let source {
      engine.detach(source)
      self.source = nil
    }
    if voiceProcessing {
      try? engine.inputNode.setVoiceProcessingEnabled(false)
      voiceProcessing = false
    }
    _ = queue.flush()
    let session = AVAudioSession.sharedInstance()
    if override == .speaker { try? session.overrideOutputAudioPort(.none) }
    override = nil
    if activated {
      try? session.setActive(false, options: .notifyOthersOnDeactivation)
      activated = false
    }
    if let saved {
      try? session.setCategory(saved.category, mode: saved.mode, options: saved.options)
      self.saved = nil
    }
    if holding {
      holding = false
      AudioStream.releaseSession()
    }
    if was != .idle { onLevels(0, 0) }
    onStopped(reason)
    onState(.stopped)
  }
}

/// The source node's samples, made once and grown only when the device asks for more at a time.
private final class AudioStreamScratch: @unchecked Sendable {
  var samples = [Int16](repeating: 0, count: 4096)
}

/// Why a stream could not start.
enum AudioStreamError: Error {
  case startedBefore
  case noMicrophone
  case noSpeaker
}

/// What the program is told of an output port.
func audioStreamOutput(of port: AVAudioSession.Port) -> AudioStreamOutput {
  switch port {
  case .headphones, .usbAudio, .lineOut: return .headset
  case .bluetoothHFP, .bluetoothA2DP, .bluetoothLE: return .bluetooth
  case .builtInReceiver: return .earpiece
  default: return .speaker
  }
}
#endif
