// Bloom's small charts on SwiftUI, as Android draws them (runtime/android/so/oxy/bloom/ui/Display.kt), cross-checked with the DOM's
// (runtime/web/src/display.ts):
//
// - `Sparkline(series, { width: 50, height: 24 })`: an axis-less trend line scaled to its own minimum and maximum, 72 × 28 by default,
//   a 1.5 stroke (round caps and joins) inset 2.5 so it is never clipped, a monotone cubic (d3's `curveMonotoneX`) or straight
//   segments (`.shape(.sharp)`), the soft fill under it (the line's colour at 24 % to nothing, from its highest point to the floor)
//   unless `.filled(false)`. `.tint` its tone: `accent` the chart blue (the web's `--chart-6-active`, else the primary), `positive`
//   the success text, `negative` the error text, `neutral` the faint text; `.bloomForeground(…)` is the line's own colour.
//   With options it is the size they give; without, the size its frame gives (72 × 28 when nothing proposes one).
// - `StatBar("Storage", used, 100)`: the label (13/15.6 medium, muted) over a capsule filled `value` of `max` (the accent over the
//   popover fill unless `.tint`/`.trackTint`), `.thickness` high (6), 8 apart; `.trailing(view)` 16 after the label, and
//   `.rangeLabels(min, max)` under the bar's ends (12/14.4, faint, tabular).
// - `MeterRing(value, total)`: the share as an arc, `.size` across (56), `.thickness` its stroke (5), the accent's arc from the top
//   clockwise with round caps over the popover ring (`.tint`, `.trackTint`), on `.backdrop` when it has one. Read as a share unless
//   `.valueText` says otherwise; `.decorative()` takes it out of VoiceOver.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// The share of `max` that `value` is, in [0, 1] (`meterFraction`): 0 for a non-finite value or a total of 0 or less.
func bloomMeterFraction(_ value: Double, _ max: Double) -> Double {
  guard value.isFinite, max.isFinite, max > 0 else { return 0 }
  return Swift.min(Swift.max(value, 0), max) / max
}

/// A length in points from a space token's name or a number written as text (`.thickness("14")`): Bloom's space scale has rungs the
/// Swift token does not name (`"14"`, `"36"`), so a number is its points.
func bloomSpacePoints(_ text: String) -> Double {
  if let points = Double(text) { return points }
  return Tokens.Space(rawValue: text)?.value ?? 0
}

// ---- Sparkline ------------------------------------------------------------------------------------

/// `Sparkline`'s options record (`{ width:, height:, accessibilityLabel: }`).
public struct SparklineOptions: BloomOptions {
  public var width: Double? = nil
  public var height: Double? = nil
  public var accessibilityLabel: String? = nil
  public init() {}
}

/// The sparkline's geometry (Display.kt's `sparklinePoints`, `monotoneTangents`, `sparklineLine`), no UI in it.
enum SparklineGeometry {
  /// The points of `data` in a `width` × `height` box, inset so the stroke is never clipped; a flat series on the middle line.
  static func points(_ data: [Double], width: Double, height: Double, inset: Double) -> [CGPoint] {
    guard data.count >= 2, let low = data.min(), let high = data.max() else { return [] }
    let span = high - low
    let usableW = max(0, width - inset * 2)
    let usableH = max(0, height - inset * 2)
    return data.enumerated().map { i, v in
      CGPoint(
        x: inset + usableW * Double(i) / Double(data.count - 1),
        y: span == 0 ? height / 2 : inset + usableH * (1 - (v - low) / span))
    }
  }

  /// The tangents of d3's `curveMonotoneX` (Fritsch-Carlson) at each point.
  static func tangents(_ p: [CGPoint]) -> [Double] {
    let n = p.count
    var t = [Double](repeating: 0, count: n)
    guard n >= 2 else { return t }
    func sign(_ x: Double) -> Double { x < 0 ? -1 : 1 }
    if n > 2 {
      for i in 1..<(n - 1) {
        let h0 = Double(p[i].x - p[i - 1].x)
        let h1 = Double(p[i + 1].x - p[i].x)
        let s0 = Double(p[i].y - p[i - 1].y) / h0
        let s1 = Double(p[i + 1].y - p[i].y) / h1
        let q = (s0 * h1 + s1 * h0) / (h0 + h1)
        let v = (sign(s0) + sign(s1)) * min(abs(s0), abs(s1), 0.5 * abs(q))
        t[i] = v.isNaN ? 0 : v
      }
    }
    func slope2(_ a: CGPoint, _ b: CGPoint, _ tangent: Double) -> Double {
      let h = Double(b.x - a.x)
      return h != 0 ? ((3 * Double(b.y - a.y)) / h - tangent) / 2 : tangent
    }
    t[0] = slope2(p[0], p[1], n > 2 ? t[1] : 0)
    t[n - 1] = slope2(p[n - 2], p[n - 1], n > 2 ? t[n - 2] : 0)
    return t
  }

  /// The line through `p`: monotone cubic segments, or straight ones (two points are always straight).
  static func line(_ p: [CGPoint], curved: Bool) -> Path {
    var path = Path()
    guard let first = p.first else { return path }
    path.move(to: first)
    if !curved || p.count == 2 {
      for point in p.dropFirst() { path.addLine(to: point) }
      return path
    }
    let t = tangents(p)
    for i in 1..<p.count {
      let a = p[i - 1], b = p[i]
      let dx = (b.x - a.x) / 3
      path.addCurve(
        to: b,
        control1: CGPoint(x: a.x + dx, y: a.y + dx * CGFloat(t[i - 1])),
        control2: CGPoint(x: b.x - dx, y: b.y - dx * CGFloat(t[i])))
    }
    return path
  }

  /// The tone's colour role (the DOM's `SPARK_TONES`; the iOS theme has no chart colours, so `accent` takes the web's fallback).
  static func role(_ tone: Tokens.SparklineTone) -> BloomColor {
    switch tone {
    case .accent: BloomColor(.primary)
    case .positive: BloomColor(.successText)
    case .negative: BloomColor(.errorText)
    case .neutral: BloomColor(.textTertiary)
    }
  }
}

/// `Sparkline(series)`, `Sparkline(series, .with { o in o.width = 240; o.height = 48 })`.
public struct Sparkline: View {
  let data: [Double]
  let options: SparklineOptions
  var tone: Tokens.SparklineTone = .accent
  var curved = true
  var isFilled = true
  var ink: BloomColor? = nil
  @Environment(\.bloomPalette) private var palette

  public init(_ data: [Double], _ options: SparklineOptions = SparklineOptions()) {
    self.data = data
    self.options = options
  }

  public func tint(_ tone: Tokens.SparklineTone) -> Self { var s = self; s.tone = tone; return s }
  public func shape(_ shape: Tokens.ChartShape) -> Self { var s = self; s.curved = shape != .sharp; return s }
  public func filled(_ value: Bool = true) -> Self { var s = self; s.isFilled = value; return s }
  /// `.foreground(…)`: the line's own colour, over the tone (the node's, not the subtree's ink).
  public func bloomForeground(_ color: BloomColor) -> Self { var s = self; s.ink = color; return s }

  public var body: some View {
    let stroke = palette.color(ink ?? SparklineGeometry.role(tone))
    let drawn = Canvas { context, size in
      let strokeWidth = 1.5
      let points = SparklineGeometry.points(data, width: size.width, height: size.height, inset: strokeWidth + 1)
      guard points.count >= 2, let first = points.first, let last = points.last else { return }
      let line = SparklineGeometry.line(points, curved: curved)
      if isFilled {
        var area = line
        area.addLine(to: CGPoint(x: last.x, y: size.height))
        area.addLine(to: CGPoint(x: first.x, y: size.height))
        area.closeSubpath()
        let top = points.map(\.y).min() ?? 0
        context.fill(area, with: .linearGradient(
          SwiftUI.Gradient(colors: [stroke.opacity(0.24), stroke.opacity(0)]),
          startPoint: CGPoint(x: 0, y: top), endPoint: CGPoint(x: 0, y: size.height)))
      }
      context.stroke(line, with: .color(stroke), style: StrokeStyle(lineWidth: strokeWidth, lineCap: .round, lineJoin: .round))
    }
    let sized = Group {
      if options.width != nil || options.height != nil {
        drawn.frame(width: CGFloat(options.width ?? 72), height: CGFloat(options.height ?? 28))
      } else {
        drawn.frame(idealWidth: 72, idealHeight: 28)
      }
    }
    if let label = options.accessibilityLabel {
      sized.accessibilityElement().accessibilityLabel(label).accessibilityAddTraits(.isImage)
    } else {
      sized.accessibilityHidden(true)
    }
  }
}

// ---- StatBar --------------------------------------------------------------------------------------

/// `StatBar(label, value, max)`: a labelled bar.
public struct StatBar: View {
  let label: String
  let value: Double
  let max: Double
  var tint = BloomColor(.primary)
  var track = BloomColor(.popover)
  var height: Double = 6
  var trailingView: AnyView? = nil
  var minLabel: String? = nil
  var maxLabel: String? = nil

  public init(_ label: String, _ value: Double, _ max: Double) {
    self.label = label
    self.value = value
    self.max = max
  }

  public func tint(_ color: BloomColor) -> Self { var s = self; s.tint = color; return s }
  public func trackTint(_ color: BloomColor) -> Self { var s = self; s.track = color; return s }
  public func thickness(_ space: Tokens.Space) -> Self { var s = self; s.height = space.value; return s }
  public func thickness(_ points: Double) -> Self { var s = self; s.height = points; return s }
  public func thickness(_ text: String) -> Self { var s = self; s.height = bloomSpacePoints(text); return s }
  /// `.trailing(view)`: at the end of the label row (a trophy, a percentage).
  public func trailing<V: View>(_ view: V) -> Self { var s = self; s.trailingView = AnyView(view); return s }
  /// `.rangeLabels(min, max)`: the values under the bar's two ends.
  public func rangeLabels(_ min: String, _ max: String) -> Self { var s = self; s.minLabel = min; s.maxLabel = max; return s }

  public var body: some View {
    let fraction = bloomMeterFraction(value, max)
    SwiftUI.VStack(alignment: .leading, spacing: 8) {
      SwiftUI.HStack(alignment: .center, spacing: 0) {
        Text(label).bloomFont(13).bloomLeading(15.6).bloomWeight(.medium).bloomForeground(BloomColor(.muted)).lines(1)
          .frame(maxWidth: .infinity, alignment: .leading)
        if let trailingView { trailingView.padding(.leading, 16) }
      }
      ProgressBar(fraction, 1).tint(tint).trackTint(track).thickness(height)
        .valueText("\(Int((fraction * 100).rounded()))%")
        .accessibilityLabel(label)
      if minLabel != nil || maxLabel != nil {
        SwiftUI.HStack(spacing: 8) {
          Text(minLabel ?? "").bloomFont(12).bloomLeading(14.4).bloomForeground(BloomColor(.textTertiary)).lines(1).monospacedDigit()
            .frame(maxWidth: .infinity, alignment: .leading)
          Text(maxLabel ?? "").bloomFont(12).bloomLeading(14.4).bloomForeground(BloomColor(.textTertiary)).lines(1).monospacedDigit()
            .textAlign(.end)
            .frame(maxWidth: .infinity, alignment: .trailing)
        }
      }
    }
  }
}

// ---- MeterRing ------------------------------------------------------------------------------------

/// `MeterRing(value, total)`: the share as an arc of a circle.
public struct MeterRing: View {
  let value: Double
  let total: Double
  var tint = BloomColor(.primary)
  var track = BloomColor(.popover)
  var backdropColor: BloomColor? = nil
  var side: Double = 56
  var stroke: Double = 5
  var reading: String? = nil
  var silent = false
  @Environment(\.bloomPalette) private var palette

  public init(_ value: Double, _ total: Double = 1) {
    self.value = value
    self.total = total
  }

  public func tint(_ color: BloomColor) -> Self { var m = self; m.tint = color; return m }
  public func trackTint(_ color: BloomColor) -> Self { var m = self; m.track = color; return m }
  public func backdrop(_ color: BloomColor) -> Self { var m = self; m.backdropColor = color; return m }
  public func size(_ space: Tokens.Space) -> Self { var m = self; m.side = space.value; return m }
  public func size(_ points: Double) -> Self { var m = self; m.side = points; return m }
  public func size(_ text: String) -> Self { var m = self; m.side = bloomSpacePoints(text); return m }
  public func thickness(_ space: Tokens.Space) -> Self { var m = self; m.stroke = space.value; return m }
  public func thickness(_ points: Double) -> Self { var m = self; m.stroke = points; return m }
  public func thickness(_ text: String) -> Self { var m = self; m.stroke = bloomSpacePoints(text); return m }
  public func valueText(_ text: String) -> Self { var m = self; m.reading = text; return m }
  public func decorative(_ value: Bool = true) -> Self { var m = self; m.silent = value; return m }

  /// What VoiceOver reads: the text given, else the share as a whole percentage.
  static func reading(_ fraction: Double, _ text: String?) -> String { text ?? "\(Int((fraction * 100).rounded()))%" }

  public var body: some View {
    let fraction = bloomMeterFraction(value, total)
    let width = CGFloat(stroke)
    let ring = SwiftUI.ZStack {
      if let backdropColor { Circle().fill(palette.color(backdropColor)) }
      Circle()
        .inset(by: width / 2)
        .stroke(palette.color(track), style: StrokeStyle(lineWidth: width, lineCap: .round))
      if fraction > 0 {
        Circle()
          .inset(by: width / 2)
          .trim(from: 0, to: CGFloat(fraction))
          .stroke(palette.color(tint), style: StrokeStyle(lineWidth: width, lineCap: .round))
          .rotationEffect(.degrees(-90))
      }
    }
    .frame(width: CGFloat(side), height: CGFloat(side))
    if silent {
      ring.accessibilityHidden(true)
    } else {
      ring.accessibilityElement().accessibilityValue(Self.reading(fraction, reading))
    }
  }
}

// ---- ProgressOutline ------------------------------------------------------------------------------

/// The outline `ProgressOutline` strokes: a rounded rectangle `inset` in from the box's edges, its corners `radius` round (kept inside a
/// box too small for them), from the top centre clockwise (the DOM's `progressOutlinePath`, Compose's).
struct ProgressOutlineShape: Shape {
  var inset: CGFloat
  var radius: CGFloat

  func path(in rect: CGRect) -> Path {
    let x0 = rect.minX + inset
    let y0 = rect.minY + inset
    let x1 = max(x0, rect.maxX - inset)
    let y1 = max(y0, rect.maxY - inset)
    let r = max(0, min(radius, (x1 - x0) / 2, (y1 - y0) / 2))
    var path = Path()
    path.move(to: CGPoint(x: rect.midX, y: y0))
    path.addLine(to: CGPoint(x: x1 - r, y: y0))
    path.addArc(center: CGPoint(x: x1 - r, y: y0 + r), radius: r, startAngle: .degrees(-90), endAngle: .degrees(0), clockwise: false)
    path.addLine(to: CGPoint(x: x1, y: y1 - r))
    path.addArc(center: CGPoint(x: x1 - r, y: y1 - r), radius: r, startAngle: .degrees(0), endAngle: .degrees(90), clockwise: false)
    path.addLine(to: CGPoint(x: x0 + r, y: y1))
    path.addArc(center: CGPoint(x: x0 + r, y: y1 - r), radius: r, startAngle: .degrees(90), endAngle: .degrees(180), clockwise: false)
    path.addLine(to: CGPoint(x: x0, y: y0 + r))
    path.addArc(center: CGPoint(x: x0 + r, y: y0 + r), radius: r, startAngle: .degrees(180), endAngle: .degrees(270), clockwise: false)
    path.closeSubpath()
    return path
  }
}

/// `ProgressOutline(value, total)`: a task's progress as a stroke round the outline of the box it covers (the kit's drop zone's upload
/// outline), drawn over the box with `.overlay(ProgressOutline(progress, 100))`. As big as its room: the line runs `.thickness` wide (2)
/// inside its edges, its corners `.cornerRadius` round (16, the box's; the line's own is that less half its width), from the top centre
/// clockwise, round capped, in `.tint` (the primary); at the whole total it closes. Its growth eases over 200 ms, linear. Decorative: the
/// box it outlines says the value in words.
public struct ProgressOutline: View {
  let value: Double
  let total: Double
  var tint = BloomColor(.primary)
  var stroke: Double = 2
  var corner: Double = 16
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ value: Double, _ total: Double = 1) {
    self.value = value
    self.total = total
  }

  public func tint(_ color: BloomColor) -> Self { var m = self; m.tint = color; return m }
  public func thickness(_ space: Tokens.Space) -> Self { var m = self; m.stroke = space.value; return m }
  public func thickness(_ points: Double) -> Self { var m = self; m.stroke = points; return m }
  public func thickness(_ text: String) -> Self { var m = self; m.stroke = bloomSpacePoints(text); return m }
  public func cornerRadius(_ token: Tokens.CornerRadius) -> Self {
    var m = self
    m.corner = Tokens.Corner(rawValue: token.rawValue)?.value ?? 9999
    return m
  }
  public func cornerRadius(_ points: Double) -> Self { var m = self; m.corner = points; return m }

  public var body: some View {
    let fraction = bloomMeterFraction(value, total)
    let width = CGFloat(stroke)
    ProgressOutlineShape(inset: width / 2, radius: CGFloat(corner) - width / 2)
      .trim(from: 0, to: CGFloat(fraction))
      .stroke(palette.color(tint), style: StrokeStyle(lineWidth: width, lineCap: .round))
      .opacity(fraction > 0 ? 1 : 0)
      .animation(reduceMotion ? nil : .linear(duration: 0.2), value: fraction)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .allowsHitTesting(false)
      .accessibilityHidden(true)
  }
}
#endif
