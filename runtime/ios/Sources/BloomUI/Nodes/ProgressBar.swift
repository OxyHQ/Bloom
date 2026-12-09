// `ProgressBar(value, total)` and `Meter(value, total)` on SwiftUI: a capsule track with the fill `value` of `total` (1 by default), the
// accent over the popover fill unless `.tint` and `.trackTint` say, `.thickness` high (6 by default), read as a share unless it is
// `.decorative()`. With `.timer(ms)` it fills from empty to full over that many milliseconds at an even pace (its value is not read):
// one animation of the fill's scale, so nothing runs per frame; `.paused(true)` holds it where it is (the elapsed time is kept, and
// the rest plays on resuming), and `.onComplete { }` runs once it is full. A length of 0 or less keeps it empty, waiting.
#if canImport(SwiftUI)
import SwiftUI

public typealias Meter = ProgressBar

public struct ProgressBar: View {
  let value: Double
  let total: Double
  var tint: BloomColor = .primary
  var track: BloomColor = .popover
  var height: Double = 6
  var silent = false
  var reading: String? = nil
  var length: Double? = nil
  var held = false
  var done: (@MainActor () -> Void)? = nil

  public init(_ value: Double, _ total: Double = 1) {
    self.value = value
    self.total = total
  }

  public func tint(_ color: BloomColor) -> Self { var c = self; c.tint = color; return c }
  public func trackTint(_ color: BloomColor) -> Self { var c = self; c.track = color; return c }
  public func thickness(_ space: Tokens.Space) -> Self { var c = self; c.height = space.value; return c }
  public func thickness(_ points: Double) -> Self { var c = self; c.height = points; return c }
  public func decorative() -> Self { var c = self; c.silent = true; return c }
  public func valueText(_ text: String) -> Self { var c = self; c.reading = text; return c }
  public func timer(_ milliseconds: Double) -> Self { var c = self; c.length = milliseconds; return c }
  public func paused(_ paused: Bool) -> Self { var c = self; c.held = paused; return c }
  public func onComplete(_ action: @escaping @MainActor () -> Void) -> Self { var c = self; c.done = action; return c }

  public var body: some View {
    let fraction = total > 0 ? min(max(value / total, 0), 1) : 0
    let bar = Group {
      if let length {
        TimedFill(length: length, held: held, tint: tint, track: track, height: height, done: done)
      } else {
        Fill(fraction: fraction, tint: tint, track: track, height: height)
      }
    }
    if silent {
      bar.accessibilityHidden(true)
    } else {
      bar.accessibilityElement().accessibilityValue(reading ?? "\(Int((fraction * 100).rounded()))%")
    }
  }
}

private struct Fill: View {
  let fraction: Double
  let tint: BloomColor
  let track: BloomColor
  let height: Double
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    Capsule().fill(palette.color(track))
      .overlay(alignment: .leading) {
        Capsule().fill(palette.color(tint)).scaleEffect(x: fraction, y: 1, anchor: .leading)
      }
      .frame(height: height)
      .clipShape(Capsule())
  }
}

/// The timed fill: its scale animates to full over what is left, and a pause holds it where the clock says it is.
private struct TimedFill: View {
  let length: Double
  let held: Bool
  let tint: BloomColor
  let track: BloomColor
  let height: Double
  let done: (@MainActor () -> Void)?
  @Environment(\.bloomPalette) private var palette
  @State private var scale: Double = 0
  /// The milliseconds already played, and when the current run started.
  @State private var played: Double = 0
  @State private var started: Date? = nil
  @State private var run = 0

  var body: some View {
    Capsule().fill(palette.color(track))
      .overlay(alignment: .leading) {
        Capsule().fill(palette.color(tint)).scaleEffect(x: scale, y: 1, anchor: .leading)
      }
      .frame(height: height)
      .clipShape(Capsule())
      .onAppear { sync() }
      .onChange(of: held) { _, _ in sync() }
      .onChange(of: length) { _, _ in sync() }
  }

  private func sync() {
    if let since = started {
      played += Date().timeIntervalSince(since) * 1000
      started = nil
    }
    run += 1
    guard length > 0 else { return }
    let at = min(played / length, 1)
    var still = Transaction()
    still.disablesAnimations = true
    withTransaction(still) { scale = at }
    if held || at >= 1 { return }
    let left = length - played
    started = Date()
    let mine = run
    withAnimation(.linear(duration: left / 1000)) { scale = 1 } completion: {
      if mine == run { done?() }
    }
  }
}
#endif
