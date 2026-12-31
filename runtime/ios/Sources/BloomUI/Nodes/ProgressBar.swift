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
  var scrub: (@MainActor (Double) -> Void)? = nil
  var shares: [Double]? = nil
  var shareTints: [BloomColor?] = []
  var corner: Double? = nil

  public init(_ value: Double, _ total: Double = 1) {
    self.value = value
    self.total = total
  }

  public func tint(_ color: BloomColor) -> Self { var c = self; c.tint = color; return c }
  public func trackTint(_ color: BloomColor) -> Self { var c = self; c.track = color; return c }
  public func thickness(_ space: Tokens.Space) -> Self { var c = self; c.height = space.value; return c }
  public func thickness(_ points: Double) -> Self { var c = self; c.height = points; return c }
  public func decorative() -> Self { var c = self; c.silent = true; return c }
  /// `.barCorner(.sm)`: the track's and the fill's corner, half the thickness (a capsule) unless it says (Android's and the DOM's).
  public func barCorner(_ token: Tokens.Corner) -> Self { var c = self; c.corner = token.value; return c }
  public func barCorner(_ points: Double) -> Self { var c = self; c.corner = points; return c }
  public func valueText(_ text: String) -> Self { var c = self; c.reading = text; return c }
  public func timer(_ milliseconds: Double) -> Self { var c = self; c.length = milliseconds; return c }
  public func paused(_ paused: Bool) -> Self { var c = self; c.held = paused; return c }
  public func onComplete(_ action: @escaping @MainActor () -> Void) -> Self { var c = self; c.done = action; return c }
  /// A bar a finger moves: a touch grows it and shows its knob, a drag moves the value, and the release gives `action` the value.
  public func onScrub(_ action: @escaping @MainActor (Double) -> Void) -> Self { var c = self; c.scrub = action; return c }
  /// `.segments(values, tints)`: the fill as several shares of `total`, one after another from the leading end, each in its tint (the
  /// fill's without one), square, the track's capsule rounding the bar's ends (a storage bar's categories).
  public func segments(_ values: [Double], _ tints: [BloomColor?]) -> Self {
    var c = self; c.shares = values; c.shareTints = tints; return c
  }
  public func segments(_ values: [Double], _ tints: [BloomColor]) -> Self { segments(values, tints.map { Optional($0) }) }
  @_disfavoredOverload public func segments(_ values: [Double], _ roles: [Tokens.ColorRole]) -> Self {
    segments(values, roles.map { BloomColor(stringLiteral: $0.rawValue) })
  }

  public var body: some View {
    if let scrub {
      return AnyView(
        ScrubFill(value: value, total: total, tint: tint, track: track, height: height, scrub: scrub)
          .environment(\.bloomMeterCorner, corner))
    }
    let fraction = total > 0 ? min(max(value / total, 0), 1) : 0
    let bar = Group {
      if let length {
        TimedFill(length: length, held: held, tint: tint, track: track, height: height, done: done)
      } else if let shares {
        SegmentsFill(shares: meterShares(shares, total), tints: shareTints, tint: tint, track: track, height: height)
      } else {
        Fill(fraction: fraction, tint: tint, track: track, height: height)
      }
    }
    let shaped = bar.environment(\.bloomMeterCorner, corner)
    if silent {
      return AnyView(shaped.accessibilityHidden(true))
    } else {
      return AnyView(shaped.accessibilityElement().accessibilityValue(reading ?? "\(Int((fraction * 100).rounded()))%"))
    }
  }
}

/// A bar a finger moves (`.onScrub`, the DOM's `bl-meter-scrub`): it grows two and a half times on touch and shows its knob; the release
/// gives the value where it came to rest.
private struct ScrubFill: View {
  let value: Double
  let total: Double
  let tint: BloomColor
  let track: BloomColor
  let height: Double
  let scrub: @MainActor (Double) -> Void
  @State private var preview: Double? = nil
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomMeterCorner) private var barCorner

  var body: some View {
    let fraction = total > 0 ? min(max((preview ?? value) / total, 0), 1) : 0
    GeometryReader { box in
      let width = box.size.width
      ZStack(alignment: .leading) {
        MeterShape(corner: barCorner).fill(palette.color(track))
          .overlay(alignment: .leading) {
            MeterShape(corner: barCorner).fill(palette.color(tint)).scaleEffect(x: fraction, y: 1, anchor: .leading)
          }
          .clipShape(MeterShape(corner: barCorner))
          .scaleEffect(x: 1, y: preview == nil ? 1 : 2.5, anchor: .bottom)
        if preview != nil {
          Circle().fill(palette.color(tint)).frame(width: 12, height: 12).offset(x: width * fraction - 6)
        }
      }
      .frame(height: height)
      .contentShape(Rectangle().inset(by: -14))
      .gesture(
        DragGesture(minimumDistance: 0)
          .onChanged { g in preview = min(max(g.location.x / max(width, 1), 0), 1) * total }
          .onEnded { g in
            let to = min(max(g.location.x / max(width, 1), 0), 1) * total
            preview = nil
            scrub(to)
          }
      )
      .animation(.easeOut(duration: 0.15), value: preview == nil)
    }
    .frame(height: height)
    .accessibilityElement()
    .accessibilityValue("\(Int((fraction * 100).rounded()))%")
    .accessibilityAdjustableAction { direction in
      let step = min(5, total / 20)
      scrub(min(max(value + (direction == .increment ? step : -step), 0), total))
    }
  }
}

private struct Fill: View {
  let fraction: Double
  let tint: BloomColor
  let track: BloomColor
  let height: Double
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomMeterCorner) private var barCorner

  var body: some View {
    MeterShape(corner: barCorner).fill(palette.color(track))
      .overlay(alignment: .leading) {
        MeterShape(corner: barCorner).fill(palette.color(tint)).scaleEffect(x: fraction, y: 1, anchor: .leading)
      }
      .frame(height: height)
      .clipShape(MeterShape(corner: barCorner))
  }
}

/// Each value's share of `total`, one after another: none runs past the track's end, and an empty or negative one is none (the DOM's and
/// Android's `meterShares`).
func meterShares(_ values: [Double], _ total: Double) -> [Double] {
  guard total.isFinite, total > 0 else { return values.map { _ in 0 } }
  var reached = 0.0
  return values.map { value in
    let start = min(total, reached)
    reached += value.isFinite ? max(0, value) : 0
    return (min(total, reached) - start) / total
  }
}

/// The segmented fill: a box per share in its tint, laid out from the leading end at its share of the track's width (`SharesLayout`), the
/// track's capsule clipping the whole.
private struct SegmentsFill: View {
  let shares: [Double]
  let tints: [BloomColor?]
  let tint: BloomColor
  let track: BloomColor
  let height: Double
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomMeterCorner) private var barCorner

  var body: some View {
    MeterShape(corner: barCorner).fill(palette.color(track))
      .overlay(alignment: .leading) {
        SharesLayout(shares: shares.filter { $0 > 0 }) {
          ForEach(Array(shares.enumerated()).filter { $0.element > 0 }, id: \.offset) { item in
            Rectangle().fill(palette.color((item.offset < tints.count ? tints[item.offset] : nil) ?? tint))
          }
        }
      }
      .frame(height: height)
      .clipShape(MeterShape(corner: barCorner))
  }
}

/// Places its subviews one after another, each as wide as its share of the proposed width and as tall as the proposal.
private struct SharesLayout: Layout {
  let shares: [Double]

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    CGSize(width: proposal.width ?? 0, height: proposal.height ?? 0)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    var reached = 0.0
    for (index, subview) in subviews.enumerated() {
      let start = (reached * bounds.width).rounded()
      reached += index < shares.count ? shares[index] : 0
      let end = min(bounds.width, (reached * bounds.width).rounded())
      subview.place(
        at: CGPoint(x: bounds.minX + start, y: bounds.minY),
        proposal: ProposedViewSize(width: max(0, end - start), height: bounds.height)
      )
    }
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
  @Environment(\.bloomMeterCorner) private var barCorner
  @State private var scale: Double = 0
  /// The milliseconds already played, and when the current run started.
  @State private var played: Double = 0
  @State private var started: Date? = nil
  @State private var run = 0

  var body: some View {
    MeterShape(corner: barCorner).fill(palette.color(track))
      .overlay(alignment: .leading) {
        MeterShape(corner: barCorner).fill(palette.color(tint)).scaleEffect(x: scale, y: 1, anchor: .leading)
      }
      .frame(height: height)
      .clipShape(MeterShape(corner: barCorner))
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
/// The track's and the fill's shape: a capsule (half the thickness) unless `.barCorner` names a corner.
struct MeterShape: Shape {
  let corner: Double?

  func path(in rect: CGRect) -> Path {
    RoundedRectangle(cornerRadius: meterCornerRadius(corner, in: rect), style: .continuous).path(in: rect)
  }
}

/// A meter's corner in `rect`: `corner` points, at most half the bar's thickness, which is also what none is (a capsule).
func meterCornerRadius(_ corner: Double?, in rect: CGRect) -> CGFloat {
  let half = min(rect.width, rect.height) / 2
  return max(0, corner.map { min(CGFloat($0), half) } ?? half)
}

private struct BloomMeterCornerKey: EnvironmentKey {
  static var defaultValue: Double? { nil }
}

extension EnvironmentValues {
  /// A meter's `.barCorner`, which its track and fill read.
  var bloomMeterCorner: Double? {
    get { self[BloomMeterCornerKey.self] }
    set { self[BloomMeterCornerKey.self] = newValue }
  }
}
#endif
