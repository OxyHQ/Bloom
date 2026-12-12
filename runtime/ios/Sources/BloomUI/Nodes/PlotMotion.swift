// How Bloom's plots move and answer a finger on SwiftUI, as the web's `plot-motion.ts` and Android's `PlotMotion.kt` do: the one
// implementation `ChartPlot` (the chart cards, BloomUI's `PriceChart`) and `Sparkline` share.
//
//   series   a line as points, each `x` across the plot (0 its leading edge, 1 its trailing edge) and `y` up it (0 its floor, 1 its
//            top): the values a node is handed, spread edge to edge (`plotSeries`)
//   draw-in  a plot's first data is revealed from its leading edge to its trailing edge over the motion token `restack`; the frame
//            before it plays draws none of it (`reveal` 0)
//   morph    new data moves the line from where it is to where it goes over `roll`: each series is read at every `x` either line has
//            a point at, and each `y` goes from the old line's to the new line's there, so the first frame is the old line and the
//            last the new one, whatever their counts; a morph that is playing hands over from where it is
//   reduced  under Reduce Motion neither plays: the plot is drawn as it ends
//
// The motion is a clock (`PlotMotion.state(at:)`), read by the plot's `Canvas` inside a `TimelineView(.animation)` that runs only
// while something plays: each frame redraws the canvas, no view is built again. The values are held to the web's by
// `runtime/plot-parity.generated.json` (`PlotMotionTests`).

import Foundation

/// A line of a plot: `xs[i]` across it and `ys[i]` up it, both fractions, `xs` ascending.
public struct PlotSeries: Equatable, Sendable {
  public var xs: [Double]
  public var ys: [Double]
  public init(xs: [Double], ys: [Double]) {
    self.xs = xs
    self.ys = ys
  }
  static let none = PlotSeries(xs: [], ys: [])
}

/// `values` spread edge to edge: the first at 0, the last at 1 (one value in the middle). A value that is not a number is 0.
public func plotSeries(_ values: [Double]) -> PlotSeries {
  let n = values.count
  return PlotSeries(
    xs: values.indices.map { n <= 1 ? 0.5 : Double($0) / Double(n - 1) },
    ys: values.map { $0.isFinite ? $0 : 0 })
}

/// The tangents of a monotone cubic through the points (Fritsch-Carlson, d3's `curveMonotoneX`), as slopes.
public func monotoneTangents(_ xs: [Double], _ ys: [Double]) -> [Double] {
  let n = xs.count
  var t = [Double](repeating: 0, count: n)
  guard n >= 2 else { return t }
  func sign(_ x: Double) -> Double { x < 0 ? -1 : 1 }
  if n > 2 {
    for i in 1..<(n - 1) {
      let h0 = xs[i] - xs[i - 1]
      let h1 = xs[i + 1] - xs[i]
      let s0 = (ys[i] - ys[i - 1]) / h0
      let s1 = (ys[i + 1] - ys[i]) / h1
      let p = (s0 * h1 + s1 * h0) / (h0 + h1)
      let v = (sign(s0) + sign(s1)) * min(abs(s0), abs(s1), 0.5 * abs(p))
      t[i] = v.isFinite ? v : 0
    }
  }
  func end(_ a: Int, _ b: Int, _ tangent: Double) -> Double {
    let h = xs[b] - xs[a]
    return h != 0 ? ((3 * (ys[b] - ys[a])) / h - tangent) / 2 : tangent
  }
  if n == 2 {
    let h = xs[1] - xs[0]
    t[0] = (ys[1] - ys[0]) / (h != 0 ? h : 1)
    t[1] = t[0]
  } else {
    t[0] = end(0, 1, t[1])
    t[n - 1] = end(n - 2, n - 1, t[n - 2])
  }
  return t
}

/// The line's height at `x`: straight between its points, or on the monotone cubic through them (the curve the plot draws). Flat past
/// its ends; 0 for a line with no points.
public func seriesAt(_ s: PlotSeries, _ x: Double, curved: Bool, tangents: [Double]? = nil) -> Double {
  let n = s.xs.count
  if n == 0 { return 0 }
  if n == 1 || x <= s.xs[0] { return s.ys[0] }
  if x >= s.xs[n - 1] { return s.ys[n - 1] }
  var lo = 0
  var hi = n - 1
  while hi - lo > 1 {
    let mid = (lo + hi) >> 1
    if s.xs[mid] <= x { lo = mid } else { hi = mid }
  }
  let h = s.xs[hi] - s.xs[lo]
  if h <= 0 { return s.ys[hi] }
  let u = (x - s.xs[lo]) / h
  let y0 = s.ys[lo]
  let y1 = s.ys[hi]
  if !curved || n == 2 { return y0 + (y1 - y0) * u }
  let t = tangents ?? monotoneTangents(s.xs, s.ys)
  let u2 = u * u
  let u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * t[lo] + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * h * t[hi]
}

/// Every `x` of `a` and of `b`, ascending, the ones closer than a millionth kept once.
func plotUnionXs(_ a: [Double], _ b: [Double]) -> [Double] {
  var out: [Double] = []
  var i = 0
  var j = 0
  func push(_ x: Double) {
    if out.isEmpty || x - out[out.count - 1] > 1e-6 { out.append(x) }
  }
  while i < a.count || j < b.count {
    if j >= b.count || (i < a.count && a[i] <= b[j]) {
      push(a[i])
      i += 1
    } else {
      push(b[j])
      j += 1
    }
  }
  return out
}

/// The line `t` of the way from `from` to `to`, both read at every `x` either has a point at: `from` itself at 0, `to` itself at 1. A
/// line with no points is read as the floor, so a new series grows from it.
public func morphSeries(_ from: PlotSeries, _ to: PlotSeries, _ t: Double, curved: Bool) -> PlotSeries {
  if t >= 1 || from == to { return to }
  if t <= 0 { return from }
  let xs = plotUnionXs(from.xs, to.xs)
  let tf = curved ? monotoneTangents(from.xs, from.ys) : nil
  let tt = curved ? monotoneTangents(to.xs, to.ys) : nil
  return PlotSeries(
    xs: xs,
    ys: xs.map { x in
      let a = seriesAt(from, x, curved: curved, tangents: tf)
      return a + (seriesAt(to, x, curved: curved, tangents: tt) - a) * t
    })
}

/// JavaScript's `Math.round`: half up, toward positive infinity, as the web picks.
@inline(__always) func plotRound(_ v: Double) -> Double { (v + 0.5).rounded(.down) }

/// The category nearest to `x` on a scale whose `count` categories run from `left` to `right`.
public func chartNearestIndex(_ x: Double, count: Int, left: Double, right: Double) -> Int {
  if count <= 1 { return 0 }
  let step = (right - left) / Double(count - 1)
  return min(count - 1, max(0, Int(plotRound((x - left) / step))))
}

/// What a key does to a scrub of `count` categories: ← → one, Home End the ends, Page Up Page Down a tenth (from none, ← → start at
/// the last, the latest value); Escape clears it.
public enum PlotKeyStep: Equatable, Sendable {
  case move(Int)
  case clear
}

/// The key's step (`ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Home`, `End`, `PageUp`, `PageDown`, `Escape`, the web's key
/// names), or `nil` for a key that does not move it.
public func plotKeyStep(_ key: String, current: Int?, count: Int) -> PlotKeyStep? {
  if count == 0 { return nil }
  let last = count - 1
  let page = max(1, Int(plotRound(Double(count) / 10)))
  func clamp(_ i: Int) -> Int { min(last, max(0, i)) }
  switch key {
  case "ArrowLeft", "ArrowDown": return .move(current.map { clamp($0 - 1) } ?? last)
  case "ArrowRight", "ArrowUp": return .move(current.map { clamp($0 + 1) } ?? last)
  case "Home": return .move(0)
  case "End": return .move(last)
  case "PageUp": return .move(clamp((current ?? last) + page))
  case "PageDown": return .move(clamp((current ?? last) - page))
  case "Escape": return .clear
  default: return nil
  }
}

/// Where the label of the category at `x` starts: centred on it, kept inside `[0, width]`.
public func chartLabelOffset(_ x: Double, labelWidth: Double, width: Double) -> Double {
  min(max(0, width - labelWidth), max(0, x - labelWidth / 2))
}

/// A CSS `cubic-bezier(x1, y1, x2, y2)` as a function of time, solved as the web solves it (Newton's method, then bisection).
public func plotCubicBezier(_ curve: [Double]) -> (Double) -> Double {
  let x1 = curve.count > 0 ? curve[0] : 0
  let y1 = curve.count > 1 ? curve[1] : 0
  let x2 = curve.count > 2 ? curve[2] : 1
  let y2 = curve.count > 3 ? curve[3] : 1
  let cx = 3 * x1
  let bx = 3 * (x2 - x1) - cx
  let ax = 1 - cx - bx
  let cy = 3 * y1
  let by = 3 * (y2 - y1) - cy
  let ay = 1 - cy - by
  func xAt(_ u: Double) -> Double { ((ax * u + bx) * u + cx) * u }
  func yAt(_ u: Double) -> Double { ((ay * u + by) * u + cy) * u }
  func dxAt(_ u: Double) -> Double { (3 * ax * u + 2 * bx) * u + cx }
  return { t in
    if t <= 0 { return 0 }
    if t >= 1 { return 1 }
    var u = t
    for _ in 0..<8 {
      let err = xAt(u) - t
      if abs(err) < 1e-6 { return yAt(u) }
      let d = dxAt(u)
      if abs(d) < 1e-6 { break }
      u -= err / d
    }
    var lo = 0.0
    var hi = 1.0
    u = t
    for _ in 0..<30 {
      let x = xAt(u)
      if abs(x - t) < 1e-6 { break }
      if x < t { lo = u } else { hi = u }
      u = (lo + hi) / 2
    }
    return yAt(u)
  }
}

/// A motion's length in milliseconds and its curve: a token of Bloom's motion scale.
public struct PlotTiming: Sendable {
  public let duration: Double
  public let curve: [Double]
  public init(duration: Double, curve: [Double]) {
    self.duration = duration
    self.curve = curve
  }
  /// The curve at `t` (0 to 1 of the duration).
  public func ease(_ t: Double) -> Double { plotCubicBezier(curve)(t) }
  /// The draw-in (`restack`) and the morph (`roll`).
  public static let drawIn = PlotTiming(duration: Tokens.Motion.restack.timing.duration, curve: Tokens.Motion.restack.timing.curve)
  public static let morph = PlotTiming(duration: Tokens.Motion.roll.timing.duration, curve: Tokens.Motion.roll.timing.curve)
}

/// What a plot shows at an instant: its series where they are, and how much of it is drawn in from its leading edge (0 to 1).
public struct PlotFrame: Equatable, Sendable {
  public var shown: [PlotSeries]
  public var reveal: Double
}

/// A plot's motion, a clock read at each frame (`state(at:)`, `now` in milliseconds): `set` hands it new data, drawn in when it is
/// its first, morphed to when it replaces some, at once under reduced motion; the same data again does nothing.
public final class PlotMotion: @unchecked Sendable {
  private(set) var target: [PlotSeries] = []
  private var from: [PlotSeries] = []
  private var curved = true
  private var revealStart: Double? = nil
  private var morphStart: Double? = nil
  let drawIn: PlotTiming
  let morph: PlotTiming

  public init(drawIn: PlotTiming = .drawIn, morph: PlotTiming = .morph) {
    self.drawIn = drawIn
    self.morph = morph
  }

  /// The data, at `now` (ms); `reduced` draws it as it ends.
  public func set(_ next: [PlotSeries], curved: Bool, now: Double, reduced: Bool) {
    let had = target.contains { !$0.xs.isEmpty }
    let has = next.contains { !$0.xs.isEmpty }
    if next == target && curved == self.curved { return }
    // Where the lines are this instant: a morph that is playing hands over from there.
    let current = shown(at: now)
    self.curved = curved
    target = next
    if !has || reduced {
      revealStart = nil
      morphStart = nil
      return
    }
    if !had {
      from = []
      morphStart = nil
      revealStart = now
    } else {
      from = current
      morphStart = now
    }
  }

  private func shown(at now: Double) -> [PlotSeries] {
    guard let start = morphStart else { return target }
    let p = min(1, max(0, (now - start) / morph.duration))
    if p >= 1 { return target }
    let t = morph.ease(p)
    return target.enumerated().map { s, to in morphSeries(s < from.count ? from[s] : .none, to, t, curved: curved) }
  }

  /// The frame at `now`.
  public func state(at now: Double) -> PlotFrame {
    var reveal = 1.0
    if let start = revealStart {
      let p = min(1, max(0, (now - start) / drawIn.duration))
      reveal = p >= 1 ? 1 : drawIn.ease(p)
    }
    return PlotFrame(shown: shown(at: now), reveal: reveal)
  }

  /// When what plays has ended (ms); `nil` when nothing plays.
  public var endsAt: Double? {
    let ends = [revealStart.map { $0 + drawIn.duration }, morphStart.map { $0 + morph.duration }].compactMap { $0 }
    return ends.max()
  }

  /// Whether something plays at `now`.
  public func playing(at now: Double) -> Bool { endsAt.map { now < $0 } ?? false }
}

/// The page's clock, in milliseconds, as the plots read it.
func plotNow(_ date: Date = Date()) -> Double { date.timeIntervalSinceReferenceDate * 1000 }
