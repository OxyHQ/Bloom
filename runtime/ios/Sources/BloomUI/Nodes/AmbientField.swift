// `AmbientField()`: the colour field behind the welcome and the chat of Gemies (its `AmbientField.tsx`, as Kotlin's AmbientField.kt
// draws it): three soft blobs of colour, a violet, an olive and an orange, entering from below and drifting, over a warm glow at the
// foot of the frame. It drifts only while awake (it appeared, or the person touched it, in the last 4.4 s; the DOM's `data-awake`),
// then keeps its place and draws no frame; a voice state other than idle keeps it drifting, as the visualiser it is then.
//
// It is drawn, not composed: one canvas, three radial gradients and an ellipse. Nothing is blurred: a radial gradient that falls to
// nothing inside its circle is the soft edge the web gets from a 70 px blur. The blobs blend with the page (`multiply` in the light
// scheme, `screen` in the dark one), as the web's `mix-blend-mode` does. At rest it is a plain `Canvas` (redrawn only when its size or
// options change); awake, a `TimelineView` at 30 frames a second. Reduce Motion, `.paused()` and the app out of the foreground hold it
// still, at rest and entered.
//
// The voice (`input`, `output`: `AudioStream.inputLevel`, `outputLevel`, 0 to 1) is the louder of the two, eased as Gemies' meter is
// (a time constant of 60 ms up, 200 ms down): it swells each blob by its reach and beats it on a 900 ms pulse, brightens it, and keeps
// the field drifting while there is one (Gemies' `AmbientField.tsx` and `useAmbientWave`). At silence nothing moves.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// `AmbientField({ layout: … })`: a screen's field, or a short card's (`sheet`), whose blobs keep a phone screen's size and spread wider.
public enum BloomAmbientLayout: String, Sendable, CaseIterable, ExpressibleByStringLiteral {
  case screen, sheet
  public init(stringLiteral value: String) { self = Self(rawValue: value) ?? .screen }
}

/// `AmbientField({ state: … })`: the hue of each blob; `thinking` and `speaking` are the voice visualiser's.
public enum BloomAmbientState: String, Sendable, CaseIterable, ExpressibleByStringLiteral {
  case idle, listening, thinking, speaking
  public init(stringLiteral value: String) { self = Self(rawValue: value) ?? .idle }

  /// Each blob's colour, `0xRRGGBB`.
  var colors: [UInt32] {
    switch self {
    case .idle, .listening: [0x8B5AE0, 0xB8C24A, 0xF26A21]
    case .thinking: [0x92400E, 0xEAB308, 0xFBBF24]
    case .speaking: [0x1E2870, 0x6366F1, 0x9333EA]
    }
  }
}

/// `AmbientField`'s options.
public struct AmbientFieldOptions: BloomOptions, Sendable, Equatable {
  /// Plays the staggered 2.4 s entry (the intro's); without it the blobs are at rest.
  public var entrance = false
  /// Holds it still (a route pushed over it keeps it composed).
  public var paused = false
  /// The field's opacity.
  public var intensity: Double = 1
  public var layout: BloomAmbientLayout = .screen
  public var state: BloomAmbientState = .idle
  /// The voice heard now, 0 to 1 (`AudioStream.inputLevel`).
  public var input: Double = 0
  /// The voice said now, 0 to 1 (`AudioStream.outputLevel`).
  public var output: Double = 0
  public init() {}

  /// The louder of the two, 0 to 1.
  var level: Double { min(1, max(0, max(input, output))) }
}

/// The field's numbers and pose (Kotlin's `AmbientField.kt`), apart from SwiftUI so they can be checked.
enum BloomAmbientGeometry {
  /// One keyframe stop of a float loop: translation in vw and vh, and scale.
  struct Stop: Sendable, Equatable {
    let x: Double, y: Double, scale: Double
  }

  /// A blob: its diameter in vmax, where it enters from and rests (vw, vh), its delay, its float loop's period and stops.
  struct Blob: Sendable {
    let w: Double, sx: Double, sy: Double, rx: Double, ry: Double
    let delay: Double, period: Double
    let a: Stop, b: Stop
  }

  static let blobs = [
    Blob(w: 51, sx: -52, sy: 70, rx: -22, ry: 50, delay: 0.85, period: 8, a: Stop(x: 4, y: 2, scale: 1.08), b: Stop(x: 2, y: -3, scale: 0.96)),
    Blob(w: 47, sx: 52, sy: 72, rx: 20, ry: 48, delay: 1.03, period: 11, a: Stop(x: -4, y: 3, scale: 0.94), b: Stop(x: -2, y: -2, scale: 1.06)),
    Blob(w: 49, sx: 12, sy: 80, rx: -2, ry: 57, delay: 1.19, period: 9.5, a: Stop(x: -3, y: -3, scale: 1.06), b: Stop(x: 2, y: 2, scale: 0.95)),
  ]

  static let driftFPS = 30.0
  /// How long the drift runs once the field wakes: the DOM's `AMBIENT_AWAKE_MS`.
  static let awakeSeconds = 4.4
  static let enterSeconds = 2.4
  static let blobOpacityLight = 0.55
  static let blobOpacityDark = 0.4
  static let restColor: UInt32 = 0xC7A377
  static let restOpacityLight = 0.122
  static let restOpacityDark = 0.078
  static let sheetReference = 800.0
  static let sheetSpread = 1.4
  static let sheetShift = 0.17
  static let origin = Stop(x: 0, y: 0, scale: 1)
  /// How strongly each blob answers the voice (the original's `amp`).
  static let reach = [1.0, 1.2, 0.9]
  /// The meter's time constants, up and down (Gemies' `LEVEL_ATTACK_MS`, `LEVEL_RELEASE_MS`).
  static let attackSeconds = 0.06
  static let releaseSeconds = 0.2
  /// The beat a voice adds over the slow drift: 0.9 s each way.
  static let pulseSeconds = 0.9
  /// Below this voice level the field is at silence.
  static let liveLevel = 0.01

  /// The eased level `elapsed` seconds after it was `from` and the meter said `to`.
  static func eased(from: Double, to: Double, elapsed: Double) -> Double {
    let tau = to > from ? attackSeconds : releaseSeconds
    return to + (from - to) * exp(-max(0, elapsed) / tau)
  }

  /// The beat at `time` seconds, 0 to 1 and back over 1.8 s, eased as a sine.
  static func pulse(_ time: Double) -> Double { 0.5 - 0.5 * cos(Double.pi * time / pulseSeconds) }

  /// How much a voice at `level` swells a blob of `reach` at `pulse`: 1 at silence.
  static func swell(reach: Double, level: Double, pulse: Double) -> Double { 1 + level * (0.3 * reach + 0.3 * (pulse - 0.5)) }

  /// A blob's opacity at `level`: its resting one brightened by half again at full voice, at most 1.
  static func brightness(_ resting: Double, level: Double) -> Double { min(1, resting * (1 + level * 0.5)) }
  static func smooth(_ t: Double) -> Double { t * t * (3 - 2 * t) }

  /// The float loop's pose at `phase` (0 to 1): origin, a, b, origin, each segment eased in and out as CSS does.
  static func pose(_ blob: Blob, phase: Double) -> Stop {
    let from: Stop, to: Stop, local: Double
    if phase >= 2.0 / 3 { from = blob.b; to = origin; local = (phase - 2.0 / 3) * 3 }
    else if phase >= 1.0 / 3 { from = blob.a; to = blob.b; local = (phase - 1.0 / 3) * 3 }
    else { from = origin; to = blob.a; local = phase * 3 }
    let e = smooth(local)
    return Stop(x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, scale: from.scale + (to.scale - from.scale) * e)
  }

  /// `cubic-bezier(0.22, 0.7, 0.24, 1)` at `x`.
  static func enterEase(_ x: Double) -> Double { cubicBezier(0.22, 0.7, 0.24, 1, x) }

  /// A CSS cubic Bézier easing at `x` (0…1).
  static func cubicBezier(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double, _ x: Double) -> Double {
    let x = min(1, max(0, x))
    if x == 0 || x == 1 { return x }
    func bx(_ t: Double) -> Double { 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t }
    func by(_ t: Double) -> Double { 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t }
    var lo = 0.0, hi = 1.0, t = x
    for _ in 0..<40 {
      t = (lo + hi) / 2
      if bx(t) < x { lo = t } else { hi = t }
    }
    return by(t)
  }

  /// Blob `i`'s entrance (its travel, its fade), `elapsed` seconds after the field appeared with an entrance.
  static func entrance(_ i: Int, elapsed: Double?) -> (enter: Double, fade: Double) {
    guard let elapsed else { return (1, 1) }
    let local = elapsed - blobs[i].delay
    return (enterEase(local / enterSeconds), enterEase(local / (enterSeconds * 0.6)))
  }

  static func rgb(_ value: UInt32, _ opacity: Double) -> SwiftUI.Color {
    SwiftUI.Color(.sRGB, red: Double(value >> 16 & 0xff) / 255, green: Double(value >> 8 & 0xff) / 255,
                  blue: Double(value & 0xff) / 255, opacity: opacity)
  }

  /// Draws the field into `size`: the floor glow, then the blobs at drift `clock` (seconds) and their entrance.
  static func draw(_ context: GraphicsContext, size: CGSize, dark: Bool, options: AmbientFieldOptions, clock: Double,
                   entranceElapsed: Double?, level: Double = 0, pulse: Double = 0.5) {
    let w = Double(size.width)
    let h = Double(size.height)
    guard w > 0, h > 0 else { return }
    let sheet = options.layout == .sheet
    let vw = w / 100 * (sheet ? sheetSpread : 1)
    let vh = h / 100
    let vmax = max(w, h, sheet ? sheetReference : 0) / 100
    let centerX = w / 2 + (sheet ? w * sheetShift : 0)
    let centerY = h / 2
    let k = options.intensity
    // The warm floor glow: an ellipse centred low in the frame.
    do {
      let rx = 0.57 * w
      let ry = 0.37 * h
      let pivot = CGPoint(x: 0.5 * w, y: 0.92 * h)
      var glow = context
      glow.translateBy(x: pivot.x, y: pivot.y)
      glow.scaleBy(x: 1, y: ry / rx)
      glow.translateBy(x: -pivot.x, y: -pivot.y)
      let a = (dark ? restOpacityDark : restOpacityLight) * k
      let gradient = Gradient(stops: [.init(color: rgb(restColor, a), location: 0), .init(color: rgb(restColor, 0), location: 0.7)])
      let r = rx * 1.2
      glow.fill(Path(ellipseIn: CGRect(x: pivot.x - r, y: pivot.y - r, width: r * 2, height: r * 2)),
                with: .radialGradient(gradient, center: pivot, startRadius: 0, endRadius: rx))
    }
    var blobs = context
    blobs.blendMode = dark ? .screen : .multiply
    let opacity = dark ? blobOpacityDark : blobOpacityLight
    let colors = options.state.colors
    for (i, blob) in Self.blobs.enumerated() {
      let (t, fade) = entrance(i, elapsed: entranceElapsed)
      let phase = clock.truncatingRemainder(dividingBy: blob.period) / blob.period
      let f = pose(blob, phase: phase)
      let diameter = blob.w * vmax
      let cx = centerX + (blob.sx + (blob.rx - blob.sx) * t) * vw + f.x * vw
      let cy = centerY + (blob.sy + (blob.ry - blob.sy) * t) * vh + f.y * vh
      let radius = diameter / 2 * (0.55 + 0.45 * t) * f.scale * swell(reach: reach[i], level: level, pulse: pulse)
      // The gradient's origin sits off the circle's centre (35 %, 35 % of its box) and falls to nothing at 64 % of it.
      let origin = CGPoint(x: cx - radius + 0.35 * 2 * radius, y: cy - radius + 0.35 * 2 * radius)
      let reach = 0.64 * 2 * radius
      let a0 = brightness(opacity * fade, level: level) * k
      guard reach > 0, a0 > 0 else { continue }
      let c = colors[i]
      let gradient = Gradient(stops: [
        .init(color: rgb(c, a0), location: 0), .init(color: rgb(c, a0 * 0.62), location: 0.35),
        .init(color: rgb(c, a0 * 0.16), location: 0.7), .init(color: rgb(c, 0), location: 1),
      ])
      blobs.fill(Path(ellipseIn: CGRect(x: origin.x - reach, y: origin.y - reach, width: reach * 2, height: reach * 2)),
                 with: .radialGradient(gradient, center: origin, startRadius: 0, endRadius: reach))
    }
  }
}

/// `AmbientField({ entrance, paused, intensity, layout, state })`: the field, filling its parent, out of the accessibility tree.
/// A touch on it (where nothing over it takes the touch) wakes it; `.paused()` holds it still.
public struct AmbientField: View {
  let options: AmbientFieldOptions
  var held = false
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.scenePhase) private var scenePhase
  /// The drift clock where it last rested (seconds), and when the present wake began.
  @State private var rested: Double = 0
  @State private var awakeSince: Date?
  @State private var appeared: Date?
  @State private var wakes = 1
  @State private var entranceDone = false
  /// The voice's ease: where it was, what the meter said last, and when.
  @State private var levelFrom = 0.0
  @State private var levelTo = 0.0
  @State private var levelAt = Date()
  public init(_ options: AmbientFieldOptions = AmbientFieldOptions()) {
    self.options = options
  }

  public func paused(_ value: Bool = true) -> Self { var f = self; f.held = value; return f }

  private var still: Bool { reduceMotion }
  private var drifting: Bool { !held && !options.paused && !still && scenePhase == .active }
  private var voiced: Bool { options.level > BloomAmbientGeometry.liveLevel && !still }
  private var endless: Bool { options.state != .idle || voiced }
  private var entering: Bool { options.entrance && !still }

  public var body: some View {
    let dark = palette.scheme == .dark
    let options = options
    let rested = rested
    let entranceStart = entering ? appeared : nil
    let live = drifting && (awakeSince != nil || endless)
    let entranceLive = entranceStart != nil && !entranceDone
    Group {
      if live || entranceLive {
        let since = awakeSince
        let endless = endless
        let (from, to, at) = (levelFrom, levelTo, levelAt)
        TimelineView(.animation(minimumInterval: 1 / BloomAmbientGeometry.driftFPS)) { timeline in
          let now = timeline.date
          let passed = since.map { now.timeIntervalSince($0) } ?? 0
          let clock = rested + (live ? (endless ? passed : min(passed, BloomAmbientGeometry.awakeSeconds)) : 0)
          let elapsed = entranceStart.map { now.timeIntervalSince($0) }
          let level = BloomAmbientGeometry.eased(from: from, to: to, elapsed: now.timeIntervalSince(at))
          let pulse = BloomAmbientGeometry.pulse(now.timeIntervalSinceReferenceDate)
          Canvas { ctx, size in
            BloomAmbientGeometry.draw(ctx, size: size, dark: dark, options: options, clock: clock, entranceElapsed: elapsed,
                                      level: level, pulse: pulse)
          }
        }
      } else {
        // At rest: entered (or the entrance done), the drift where it last stopped.
        Canvas { ctx, size in
          BloomAmbientGeometry.draw(ctx, size: size, dark: dark, options: options, clock: rested, entranceElapsed: nil)
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .accessibilityHidden(true)
    .contentShape(Rectangle())
    .simultaneousGesture(DragGesture(minimumDistance: 0).onChanged { value in
      if value.translation == .zero { wake() }
    })
    .onAppear {
      if appeared == nil { appeared = Date() }
      if drifting {
        awakeSince = Date()
        wakes += 1
      }
    }
    // Each wake drifts it for 4.4 s from where it is, then it rests there.
    .task(id: "\(wakes)#\(drifting)#\(endless)") {
      guard drifting, !endless, let since = awakeSince else { return }
      let left = BloomAmbientGeometry.awakeSeconds - Date().timeIntervalSince(since)
      if left > 0 { try? await Task.sleep(for: .seconds(left)) }
      guard !Task.isCancelled else { return }
      settle()
    }
    .task(id: entering) {
      // The entrance's own frames end with it.
      guard entering else { return }
      try? await Task.sleep(for: .seconds(BloomAmbientGeometry.blobs.last!.delay + BloomAmbientGeometry.enterSeconds))
      if !Task.isCancelled { entranceDone = true }
    }
    // Each reading of the meter: the ease goes on from where it is now towards it.
    .onChange(of: options.level) { _, now in
      let date = Date()
      levelFrom = BloomAmbientGeometry.eased(from: levelFrom, to: levelTo, elapsed: date.timeIntervalSince(levelAt))
      levelTo = now
      levelAt = date
    }
    .onChange(of: drifting) { _, now in
      if now { awakeSince = Date() } else { settle() }
    }
    // A voice state drifts for as long as it lasts; back to idle, it rests 4.4 s later.
    .onChange(of: endless) { _, _ in
      guard drifting else { return }
      settle()
      awakeSince = Date()
      wakes += 1
    }
  }

  /// A touch: drift again from where it rests.
  private func wake() {
    guard drifting else { return }
    settle()
    awakeSince = Date()
    wakes += 1
  }

  /// The drift stops where it is.
  private func settle() {
    if let since = awakeSince {
      let passed = Date().timeIntervalSince(since)
      rested += endless ? passed : min(passed, BloomAmbientGeometry.awakeSeconds)
    }
    awakeSince = nil
  }
}
#endif
