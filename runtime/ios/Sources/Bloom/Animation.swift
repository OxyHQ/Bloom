// Bloom (stdlib/Bloom/Animation.bloom): a timing (`Animation.timingCurve(…, duration:)`, in milliseconds, a cubic Bézier and a wait)
// and keyframes (`KeyframeTrack.opacity(from:_:)`): values, which BloomUI's `.animation` and `.keyframes` play. Named `BloomAnimation`,
// `BloomKeyframe` and `BloomKeyframeTrack` here (Renames.swift): SwiftUI has its own.
import Foundation
#if canImport(QuartzCore) && os(iOS)
import QuartzCore

@MainActor
private final class DisplayFrame: NSObject {
  let completion: CheckedContinuation<Double, Never>

  init(_ completion: CheckedContinuation<Double, Never>) {
    self.completion = completion
    super.init()
    // The link retains its target until the one callback invalidates it.
    CADisplayLink(target: self, selector: #selector(tick(_:))).add(to: .main, forMode: .common)
  }

  @objc func tick(_ link: CADisplayLink) {
    let ms = link.timestamp * 1000
    link.invalidate()
    completion.resume(returning: ms)
  }
}
#endif

@MainActor public func nextDisplayFrame() async throws -> Double {
  #if canImport(QuartzCore) && os(iOS)
  return await withCheckedContinuation { _ = DisplayFrame($0) }
  #else
  try? await Task.sleep(nanoseconds: 16_000_000)
  return ProcessInfo.processInfo.systemUptime * 1000
  #endif
}

public struct BloomAnimation: Sendable, Equatable, Hashable {
  public let duration: Double
  public let curve: [Double]
  public let wait: Double

  public init(duration: Double, curve: [Double], wait: Double) {
    self.duration = duration
    self.curve = curve
    self.wait = wait
  }

  public static func timingCurve(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double, duration: Double) -> BloomAnimation {
    BloomAnimation(duration: duration, curve: [x1, y1, x2, y2], wait: 0)
  }
  public static func linear(duration: Double) -> BloomAnimation { BloomAnimation(duration: duration, curve: [0, 0, 1, 1], wait: 0) }
  public static func easeIn(duration: Double) -> BloomAnimation { BloomAnimation(duration: duration, curve: [0.42, 0, 1, 1], wait: 0) }
  public static func easeOut(duration: Double) -> BloomAnimation { BloomAnimation(duration: duration, curve: [0, 0, 0.58, 1], wait: 0) }
  public static func easeInOut(duration: Double) -> BloomAnimation {
    BloomAnimation(duration: duration, curve: [0.42, 0, 0.58, 1], wait: 0)
  }
  public static func ease(duration: Double) -> BloomAnimation { BloomAnimation(duration: duration, curve: [0.25, 0.1, 0.25, 1], wait: 0) }

  /// The same timing after `milliseconds`.
  public func delay(_ milliseconds: Double) -> BloomAnimation { BloomAnimation(duration: duration, curve: curve, wait: milliseconds) }
}

public struct BloomKeyframe: Sendable, Equatable, Hashable {
  public let value: Double
  public let duration: Double
  public let curve: [Double]

  public init(value: Double, duration: Double, curve: [Double]) {
    self.value = value
    self.duration = duration
    self.curve = curve
  }

  public static func linear(_ value: Double, duration: Double) -> BloomKeyframe {
    BloomKeyframe(value: value, duration: duration, curve: [0, 0, 1, 1])
  }

  public static func timingCurve(
    _ value: Double, _ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double, duration: Double
  ) -> BloomKeyframe {
    BloomKeyframe(value: value, duration: duration, curve: [x1, y1, x2, y2])
  }
}

public struct BloomKeyframeTrack: Sendable, Equatable, Hashable {
  public let property: String
  public let from: Double
  public let keyframes: [BloomKeyframe]

  public init(property: String, from: Double, keyframes: [BloomKeyframe]) {
    self.property = property
    self.from = from
    self.keyframes = keyframes
  }

  public static func opacity(from: Double, _ keyframes: [BloomKeyframe]) -> BloomKeyframeTrack {
    BloomKeyframeTrack(property: "opacity", from: from, keyframes: keyframes)
  }
  public static func x(from: Double, _ keyframes: [BloomKeyframe]) -> BloomKeyframeTrack {
    BloomKeyframeTrack(property: "x", from: from, keyframes: keyframes)
  }
  public static func y(from: Double, _ keyframes: [BloomKeyframe]) -> BloomKeyframeTrack {
    BloomKeyframeTrack(property: "y", from: from, keyframes: keyframes)
  }
  public static func scale(from: Double, _ keyframes: [BloomKeyframe]) -> BloomKeyframeTrack {
    BloomKeyframeTrack(property: "scale", from: from, keyframes: keyframes)
  }
  public static func rotation(from: Double, _ keyframes: [BloomKeyframe]) -> BloomKeyframeTrack {
    BloomKeyframeTrack(property: "rotation", from: from, keyframes: keyframes)
  }
  public static func maskX(from: Double, _ keyframes: [BloomKeyframe]) -> BloomKeyframeTrack {
    BloomKeyframeTrack(property: "maskX", from: from, keyframes: keyframes)
  }

  /// The whole track's length in milliseconds.
  public var duration: Double { keyframes.reduce(0) { $0 + $1.duration } }

  /// The value `t` milliseconds in (held at the last keyframe's after the end).
  public func value(at t: Double) -> Double {
    var start = from
    var at = 0.0
    for frame in keyframes {
      if t < at + frame.duration, frame.duration > 0 {
        let p = bezierProgress((t - at) / frame.duration, frame.curve)
        return start + (frame.value - start) * p
      }
      at += frame.duration
      start = frame.value
    }
    return start
  }
}

/// CSS's `cubic-bezier(x1, y1, x2, y2)` at time fraction `x` (0…1): the curve's y where its x is `x`.
public func bezierProgress(_ x: Double, _ curve: [Double]) -> Double {
  guard curve.count == 4 else { return x }
  let (x1, y1, x2, y2) = (curve[0], curve[1], curve[2], curve[3])
  let t0 = min(1, max(0, x))
  func sample(_ a: Double, _ b: Double, _ t: Double) -> Double {
    let u = 1 - t
    return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t
  }
  // Newton's method on x(t), then bisection where it stalls.
  var t = t0
  for _ in 0..<8 {
    let dx = sample(x1, x2, t) - t0
    let u = 1 - t
    let d = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2)
    if abs(dx) < 1e-6 { return sample(y1, y2, t) }
    if abs(d) < 1e-6 { break }
    t -= dx / d
  }
  var lo = 0.0, hi = 1.0
  t = t0
  for _ in 0..<30 {
    let v = sample(x1, x2, t)
    if abs(v - t0) < 1e-6 { break }
    if v < t0 { lo = t } else { hi = t }
    t = (lo + hi) / 2
  }
  return sample(y1, y2, t)
}
