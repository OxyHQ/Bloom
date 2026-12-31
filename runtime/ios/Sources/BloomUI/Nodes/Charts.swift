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
    let fractions = fractions(data)
    return fractions.enumerated().map { i, f in
      CGPoint(
        x: inset + max(0, width - inset * 2) * Double(i) / Double(fractions.count - 1),
        y: inset + max(0, height - inset * 2) * (1 - f))
    }
  }

  /// A sparkline's values as fractions of their own span (0 the lowest, 1 the highest; a flat series on the middle line): the web's
  /// `sparklineFractions`. None for fewer than two.
  static func fractions(_ data: [Double]) -> [Double] {
    guard data.count >= 2, let low = data.min(), let high = data.max() else { return [] }
    let span = high - low
    return data.map { span == 0 ? 0.5 : ($0 - low) / span }
  }

  /// The tangents of d3's `curveMonotoneX` (Fritsch-Carlson) at each point.
  static func tangents(_ p: [CGPoint]) -> [Double] {
    monotoneTangents(p.map { Double($0.x) }, p.map { Double($0.y) })
  }

  /// The line through `p`: monotone cubic segments, or straight ones (two points are always straight).
  static func line(_ p: [CGPoint], curved: Bool) -> Path {
    var path = Path()
    append(&path, p, curved: curved, move: true)
    return path
  }

  /// `p` added to `path` as straight segments or a monotone cubic, from where the path is (or moving to its first point).
  static func append(_ path: inout Path, _ p: [CGPoint], curved: Bool, move: Bool) {
    guard let first = p.first else { return }
    if move { path.move(to: first) } else { path.addLine(to: first) }
    if !curved || p.count <= 2 {
      for point in p.dropFirst() { path.addLine(to: point) }
      return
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
  }

  /// The tone's colour role (the DOM's `PLOT_TONES`): `accent` the chart blue's emphasis, as the web's `--chart-6-active`.
  static func role(_ tone: Tokens.SparklineTone) -> BloomColor {
    switch tone {
    case .accent: BloomColor(.chart6Active)
    case .positive: BloomColor(.successText)
    case .negative: BloomColor(.errorText)
    case .neutral: BloomColor(.textTertiary)
    }
  }
}

/// A plot's motion played: its canvas redrawn each frame while a draw-in or a morph plays (`TimelineView(.animation)`), paused
/// otherwise; `draw` is handed the frame. The motion is told the data in the body (an idempotent call on the motion object, which no
/// view observes), so the first frame drawn is already the draw-in's first: none of the line.
struct PlotCanvas: View {
  let motion: PlotMotion
  let draw: (inout GraphicsContext, CGSize, PlotFrame) -> Void
  /// Bumped when the motion ends, so the timeline pauses.
  @State private var ended = 0

  var body: some View {
    let now = plotNow()
    let playing = motion.playing(at: now)
    TimelineView(.animation(minimumInterval: nil, paused: !playing)) { context in
      Canvas { graphics, size in
        draw(&graphics, size, motion.state(at: plotNow(context.date)))
      }
    }
    .task(id: motion.endsAt) {
      guard let end = motion.endsAt, end > now else { return }
      try? await Task.sleep(nanoseconds: UInt64((end - now) * 1_000_000) + 16_000_000)
      ended &+= 1
    }
  }
}

/// A plot's scrub on SwiftUI, as the web's `plotScrub`: a finger drawn across it sideways (scrolling still scrolls) or a pointer over
/// it picks the nearest category (`pick`, `nil` outside), a selection tick on each new one; lifting the finger or the pointer leaving
/// chooses none, so the plot returns to its latest value. To VoiceOver it is adjustable: swiping up and down steps through the
/// categories (from none, the latest), its value the category's words.
struct PlotScrub: ViewModifier {
  let count: Int
  let current: Int?
  let choose: (Int?) -> Void
  let pick: (CGPoint, CGSize) -> Int?
  let valueText: String?
  @State private var size: CGSize = .zero
  @State private var scrubbing = false

  func body(content: Content) -> some View {
    content
      .contentShape(Rectangle())
      .background(GeometryReader { proxy in
        Color.clear
          .onAppear { size = proxy.size }
          .onChange(of: proxy.size) { _, next in size = next }
      })
      .simultaneousGesture(
        DragGesture(minimumDistance: 0)
          .onChanged { drag in
            // Sideways is a scrub; a drag that starts up or down is the page's scroll.
            if !scrubbing && abs(drag.translation.height) > abs(drag.translation.width) && abs(drag.translation.height) > 8 {
              return
            }
            scrubbing = true
            choose(pick(drag.location, size))
          }
          .onEnded { _ in
            scrubbing = false
            choose(nil)
          })
      .onContinuousHover { phase in
        switch phase {
        case .active(let at): choose(pick(at, size))
        case .ended: choose(nil)
        }
      }
      .sensoryFeedback(.selection, trigger: scrubbing ? current : nil)
      .accessibilityElement()
      .accessibilityValue(valueText ?? "")
      .accessibilityAdjustableAction { direction in
        let key = direction == .increment ? "ArrowRight" : "ArrowLeft"
        if case .move(let next) = plotKeyStep(key, current: current, count: count) { choose(next) }
      }
  }
}

/// `Sparkline(series)`, `Sparkline(series, .with { o in o.width = 240; o.height = 48 })`: drawn in the first time it has data, morphed
/// when its data changes (`PlotMotion`), neither under Reduce Motion. `.activeIndex($index)` makes it scrub (opt in): the hairline to
/// the floor and the dot on the point a finger or the pointer is over.
public struct Sparkline: View {
  let data: [Double]
  let options: SparklineOptions
  var tone: Tokens.SparklineTone = .accent
  var curved = true
  var isFilled = true
  var ink: BloomColor? = nil
  var active: Binding<Int?>? = nil
  @State private var motion = PlotMotion()
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ data: [Double], _ options: SparklineOptions = SparklineOptions()) {
    self.data = data
    self.options = options
  }

  public func tint(_ tone: Tokens.SparklineTone) -> Self { var s = self; s.tone = tone; return s }
  public func shape(_ shape: Tokens.ChartShape) -> Self { var s = self; s.curved = shape != .sharp; return s }
  public func filled(_ value: Bool = true) -> Self { var s = self; s.isFilled = value; return s }
  /// `.activeIndex($index)`: the point under a finger drawn across it or the pointer, `nil` once it lifts or leaves.
  public func activeIndex(_ index: Binding<Int?>) -> Self { var s = self; s.active = index; return s }
  /// `.foreground(…)`: the line's own colour, over the tone (the node's, not the subtree's ink).
  public func bloomForeground(_ color: BloomColor) -> Self { var s = self; s.ink = color; return s }

  static let strokeWidth = 1.5
  static let inset = strokeWidth + 1

  public var body: some View {
    let stroke = palette.color(ink ?? SparklineGeometry.role(tone))
    let page = palette.color(BloomColor(.background))
    let fractions = SparklineGeometry.fractions(data)
    let count = fractions.count
    let _ = motion.set(count < 2 ? [] : [plotSeries(fractions)], curved: curved, now: plotNow(), reduced: reduceMotion)
    let at = active?.wrappedValue
    let curved = curved
    let isFilled = isFilled
    let drawn = PlotCanvas(motion: motion) { context, size, frame in
      guard let shown = frame.shown.first, shown.xs.count >= 2 else { return }
      let inset = Sparkline.inset
      let x = { (f: Double) in CGFloat(inset + max(0, Double(size.width) - inset * 2) * f) }
      let y = { (f: Double) in CGFloat(inset + max(0, Double(size.height) - inset * 2) * (1 - f)) }
      let points = shown.xs.indices.map { CGPoint(x: x(shown.xs[$0]), y: y(shown.ys[$0])) }
      let line = SparklineGeometry.line(points, curved: curved)
      var layer = context
      if frame.reveal < 1 {
        layer.clip(to: Path(CGRect(x: -2, y: -2, width: 2 + frame.reveal * Double(size.width), height: Double(size.height) + 4)))
      }
      if isFilled, let first = points.first, let last = points.last {
        var area = line
        area.addLine(to: CGPoint(x: last.x, y: size.height))
        area.addLine(to: CGPoint(x: first.x, y: size.height))
        area.closeSubpath()
        layer.fill(area, with: .linearGradient(
          SwiftUI.Gradient(colors: [stroke.opacity(0.24), stroke.opacity(0)]),
          startPoint: CGPoint(x: 0, y: area.boundingRect.minY), endPoint: CGPoint(x: 0, y: size.height)))
      }
      layer.stroke(line, with: .color(stroke), style: StrokeStyle(lineWidth: Sparkline.strokeWidth, lineCap: .round, lineJoin: .round))
      if let at, at >= 0, at < count {
        let f = count <= 1 ? 0.5 : Double(at) / Double(count - 1)
        let p = CGPoint(x: x(f), y: y(seriesAt(shown, f, curved: curved)))
        var hairline = Path()
        hairline.move(to: CGPoint(x: p.x, y: 0))
        hairline.addLine(to: CGPoint(x: p.x, y: size.height))
        context.stroke(hairline, with: .color(stroke.opacity(0.35)), lineWidth: 1)
        context.fill(Path(ellipseIn: CGRect(x: p.x - 4.25, y: p.y - 4.25, width: 8.5, height: 8.5)), with: .color(page))
        context.fill(Path(ellipseIn: CGRect(x: p.x - 3.5, y: p.y - 3.5, width: 7, height: 7)), with: .color(stroke))
      }
    }
    let sized = Group {
      if options.width != nil || options.height != nil {
        drawn.frame(width: CGFloat(options.width ?? 72), height: CGFloat(options.height ?? 28))
      } else {
        drawn.frame(idealWidth: 72, idealHeight: 28)
      }
    }
    if let active {
      sized
        .modifier(PlotScrub(
          count: count,
          current: active.wrappedValue,
          choose: { next in if next != active.wrappedValue { active.wrappedValue = next } },
          pick: { point, size in
            count < 2 ? nil : chartNearestIndex(Double(point.x), count: count, left: Sparkline.inset, right: Double(size.width) - Sparkline.inset)
          },
          valueText: active.wrappedValue.flatMap { $0 >= 0 && $0 < data.count ? data[$0].formatted() : nil }))
        .accessibilityLabel(options.accessibilityLabel ?? "")
    } else if let label = options.accessibilityLabel {
      sized.accessibilityElement().accessibilityLabel(label).accessibilityAddTraits(.isImage)
    } else {
      sized.accessibilityHidden(true)
    }
  }
}

// ---- ChartPlot ------------------------------------------------------------------------------------

/// The categories a run of zeros of a line covers (dashed), and the runs between (solid, reaching one point into the zeros at each
/// side): the web's `chartIdleRuns`.
func chartIdleRuns(_ values: [Double]) -> [(dashed: Bool, from: Int, to: Int)] {
  var runs: [(dashed: Bool, from: Int, to: Int)] = []
  var i = 0
  while i < values.count {
    let zero = values[i] == 0
    var end = i
    while end + 1 < values.count && (values[end + 1] == 0) == zero { end += 1 }
    if zero {
      runs.append((true, i, end))
    } else {
      runs.append((false, max(0, i - 1), min(values.count - 1, end + 1)))
    }
    i = end + 1
  }
  return runs
}

/// `ChartPlot(series, $hovered)`: a cartesian chart's plot, as the web's `chart-plot.ts` and Android's `ChartPlot.kt` draw it. Each
/// series' line as fractions of the plot's height (0 its floor, 1 its top), one value per category, spread edge to edge across its
/// content box (its `.padding` insets it; what it draws may reach into that padding):
///
///   grid       `.gridLines([fractions])`: a 1 dashed (4 4) line across at each, in the muted fill
///   reference  `.referenceLine(fraction)`: a 1 dashed (2 3) line across there, in the tertiary text (a price's previous close)
///   areas      each series' band in order: stacked on the one before (`.stacked`), from the floor (`.overlap`) or one fill under a
///              line (`.line`), its colour fading down (55% to 4% at 60%, 40% to 4% overlapping, 32% to nothing under a line); its
///              top 2 thick in the colour's emphasis (its colour under a line, a run of zeros 5 5 dashed in the tertiary text)
///   bars       `.bars([fractions])`: one bar per category from the floor, 60% of a step wide (1 to 6), the tertiary text at 35%
///   cursor     at the hovered category, a 1 dashed (4 4) rule from the top to the floor in the border colour
///   dots       one per series on its line there, 4 round in the emphasis (the tertiary text on a line's zero), ringed 2 in the card
///   label      `.labels([text])`: the hovered category's words 4 above the plot's top, centred on the cursor and kept inside it
///              (caption 1 medium, tabular, the muted text)
///
/// `.palette(n)` the first series' chart colour, the next the next; `.tint(tone)` gives the first a sparkline's tone instead. Its
/// first data is drawn in from the leading edge, new data morphs from where the lines are (`PlotMotion`), neither under Reduce Motion.
/// With a `hovered` binding it scrubs (`PlotScrub`): a finger drawn across it or the pointer over it sets the nearest category, none
/// once it lifts or leaves; VoiceOver adjusts it, its value the category's label (the last one's at rest).
public struct ChartPlot: View {
  let series: [[Double]]
  let hovered: Binding<Int?>?
  var style: Tokens.ChartPlotStyle = .stacked
  var curved = true
  var grid: [Double] = []
  var first = 1
  var tone: Tokens.SparklineTone? = nil
  var reference: Double? = nil
  var barValues: [Double] = []
  var words: [String] = []
  @State private var motion = PlotMotion()
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ series: [[Double]], _ hovered: Binding<Int?>? = nil) {
    self.series = series
    self.hovered = hovered
  }

  public func style(_ style: Tokens.ChartPlotStyle) -> Self { var p = self; p.style = style; return p }
  public func shape(_ shape: Tokens.ChartShape) -> Self { var p = self; p.curved = shape != .sharp; return p }
  public func gridLines(_ lines: [Double]) -> Self { var p = self; p.grid = lines; return p }
  public func palette(_ n: Int) -> Self { var p = self; p.first = max(1, n); return p }
  public func palette(_ n: Double) -> Self { palette(n.isFinite ? Int(n.rounded(.down)) : 1) }
  public func tint(_ tone: Tokens.SparklineTone?) -> Self { var p = self; p.tone = tone; return p }
  public func referenceLine(_ fraction: Double?) -> Self { var p = self; p.reference = fraction; return p }
  public func bars(_ values: [Double]) -> Self { var p = self; p.barValues = values; return p }
  public func labels(_ words: [String]) -> Self { var p = self; p.words = words; return p }

  /// The colour of series `s` (or its emphasis): the tint's tone for the first when it has one, else the theme's chart colour.
  static func colour(_ s: Int, emphasis: Bool, first: Int, tone: Tokens.SparklineTone?) -> BloomColor {
    if s == 0, let tone { return SparklineGeometry.role(tone) }
    let n = ((first - 1 + s) % 9 + 9) % 9 + 1
    let roles: [Tokens.Color] = emphasis
      ? [.chart1Active, .chart2Active, .chart3Active, .chart4Active, .chart5Active, .chart6Active, .chart7Active, .chart8Active, .chart9Active]
      : [.chart1, .chart2, .chart3, .chart4, .chart5, .chart6, .chart7, .chart8, .chart9]
    return BloomColor(roles[n - 1])
  }

  var count: Int { series.reduce(0) { max($0, $1.count) } }

  public var body: some View {
    let targets = series.map(plotSeries) + (barValues.isEmpty ? [] : [plotSeries(barValues)])
    let _ = motion.set(targets, curved: curved, now: plotNow(), reduced: reduceMotion)
    let n = count
    let active = hovered?.wrappedValue.flatMap { $0 >= 0 && $0 < n ? $0 : nil }
    let look = PlotLook(
      series: series, style: style, curved: curved, grid: grid, reference: reference, bars: barValues,
      tones: series.indices.map { palette.color(Self.colour($0, emphasis: false, first: first, tone: tone)) },
      emphases: series.indices.map { palette.color(Self.colour($0, emphasis: true, first: first, tone: tone)) },
      gridInk: palette.color(BloomColor(.mutedFill)), idleInk: palette.color(BloomColor(.textTertiary)),
      cursorInk: palette.color(BloomColor(.border)), ring: palette.color(BloomColor(.card)),
      labelInk: palette.color(BloomColor(.muted)), active: active, label: active.flatMap { $0 < words.count ? words[$0] : nil })
    let drawn = PlotCanvas(motion: motion) { context, size, frame in look.draw(&context, size, frame) }
      .frame(maxWidth: .infinity)
    if let hovered {
      drawn.modifier(PlotScrub(
        count: n,
        current: active,
        choose: { next in if next != hovered.wrappedValue { hovered.wrappedValue = next } },
        pick: { point, size in
          guard n > 0, point.x >= 0, point.x <= size.width, point.y >= 0, point.y <= size.height else { return nil }
          return chartNearestIndex(Double(point.x), count: n, left: 0, right: Double(size.width))
        },
        valueText: (active ?? (words.isEmpty ? nil : words.count - 1)).flatMap { $0 < words.count ? words[$0] : nil }))
    } else {
      drawn.accessibilityElement().accessibilityAddTraits(.isImage)
    }
  }
}

/// What a `ChartPlot` frame is drawn from: its data, look and colours, resolved once per body.
struct PlotLook {
  let series: [[Double]]
  let style: Tokens.ChartPlotStyle
  let curved: Bool
  let grid: [Double]
  let reference: Double?
  let bars: [Double]
  let tones: [SwiftUI.Color]
  let emphases: [SwiftUI.Color]
  let gridInk: SwiftUI.Color
  let idleInk: SwiftUI.Color
  let cursorInk: SwiftUI.Color
  let ring: SwiftUI.Color
  let labelInk: SwiftUI.Color
  let active: Int?
  let label: String?

  func draw(_ context: inout GraphicsContext, _ size: CGSize, _ frame: PlotFrame) {
    let w = Double(size.width)
    let h = Double(size.height)
    guard w > 0, h > 0 else { return }
    let n = series.reduce(0) { max($0, $1.count) }
    let x = { (f: Double) in CGFloat(f * w) }
    let y = { (f: Double) in CGFloat(h - f * h) }
    let xAt = { (i: Int, count: Int) in count <= 1 ? CGFloat(w / 2) : CGFloat(Double(i) * w / Double(count - 1)) }
    func across(_ f: Double) -> Path {
      var p = Path()
      p.move(to: CGPoint(x: 0, y: y(f)))
      p.addLine(to: CGPoint(x: CGFloat(w), y: y(f)))
      return p
    }
    for f in grid { context.stroke(across(f), with: .color(gridInk), style: StrokeStyle(lineWidth: 1, dash: [4, 4])) }
    if let reference, reference.isFinite {
      context.stroke(across(reference), with: .color(idleInk), style: StrokeStyle(lineWidth: 1, dash: [2, 3]))
    }
    let line = style == .line
    let shown = frame.shown
    let points = { (s: PlotSeries) in s.xs.indices.map { CGPoint(x: x(s.xs[$0]), y: y(s.ys[$0])) } }
    var layer = context
    if frame.reveal < 1 {
      layer.clip(to: Path(CGRect(x: -8, y: -h, width: 8 + frame.reveal * w, height: h * 3)))
    }
    for (s, values) in series.enumerated() {
      let now = s < shown.count ? shown[s] : .none
      let top = points(now)
      guard !top.isEmpty else { continue }
      let floor = style == .stacked && s > 0 && s - 1 < shown.count
        ? points(shown[s - 1]) : top.map { CGPoint(x: $0.x, y: y(0)) }
      var band = Path()
      SparklineGeometry.append(&band, top, curved: curved, move: true)
      SparklineGeometry.append(&band, floor.reversed(), curved: curved, move: false)
      band.closeSubpath()
      let bounds = band.boundingRect
      let peak = line ? 0.32 : (style == .overlap ? 0.4 : 0.55) * 0.6
      let foot = line ? 0 : 0.04 * 0.6
      layer.fill(band, with: .linearGradient(
        SwiftUI.Gradient(colors: [tones[s].opacity(peak), tones[s].opacity(foot)]),
        startPoint: CGPoint(x: 0, y: bounds.minY), endPoint: CGPoint(x: 0, y: bounds.maxY)))
      if !line {
        layer.stroke(SparklineGeometry.line(top, curved: curved), with: .color(emphases[s]), lineWidth: 2)
        continue
      }
      // A line's idle runs are the data's, read along the line as it is now.
      let count = values.count
      for run in chartIdleRuns(values) {
        let from = count <= 1 ? 0.5 : Double(run.from) / Double(count - 1)
        let to = count <= 1 ? 0.5 : Double(run.to) / Double(count - 1)
        let part = now.xs.indices.filter { now.xs[$0] >= from - 1e-9 && now.xs[$0] <= to + 1e-9 }.map { top[$0] }
        let path = SparklineGeometry.line(part, curved: curved)
        if run.dashed {
          layer.stroke(path, with: .color(idleInk), style: StrokeStyle(lineWidth: 2, dash: [5, 5]))
        } else {
          layer.stroke(path, with: .color(tones[s]), lineWidth: 2)
        }
      }
    }
    if !bars.isEmpty, series.count < shown.count {
      let barLine = shown[series.count]
      let step = bars.count <= 1 ? w : w / Double(bars.count - 1)
      let width = min(6, max(1, step * 0.6))
      for i in bars.indices {
        let f = bars.count <= 1 ? 0.5 : Double(i) / Double(bars.count - 1)
        let height = max(0, seriesAt(barLine, f, curved: false)) * h
        let rect = CGRect(x: Double(xAt(i, bars.count)) - width / 2, y: h - height, width: width, height: height)
        layer.fill(Path(rect), with: .color(idleInk.opacity(0.35)))
      }
    }
    guard let at = active, at < n else { return }
    let cx = xAt(at, n)
    var cursor = Path()
    cursor.move(to: CGPoint(x: cx, y: 0))
    cursor.addLine(to: CGPoint(x: cx, y: CGFloat(h)))
    context.stroke(cursor, with: .color(cursorInk), style: StrokeStyle(lineWidth: 1, dash: [4, 4]))
    for (s, values) in series.enumerated() where s < shown.count && at < values.count {
      let f = n <= 1 ? 0.5 : Double(at) / Double(n - 1)
      let p = CGPoint(x: cx, y: y(seriesAt(shown[s], f, curved: curved)))
      let idle = line && values[at] == 0
      context.fill(Path(ellipseIn: CGRect(x: p.x - 5, y: p.y - 5, width: 10, height: 10)), with: .color(ring))
      context.fill(Path(ellipseIn: CGRect(x: p.x - 3, y: p.y - 3, width: 6, height: 6)), with: .color(idle ? idleInk : emphases[s]))
    }
    if let label {
      let text = context.resolve(
        SwiftUI.Text(verbatim: label).font(.system(size: 12, weight: .medium).monospacedDigit()).foregroundColor(labelInk))
      let measured = text.measure(in: CGSize(width: CGFloat.infinity, height: CGFloat.infinity))
      let left = chartLabelOffset(Double(cx), labelWidth: Double(measured.width), width: w)
      context.draw(text, at: CGPoint(x: CGFloat(left), y: -4), anchor: .bottomLeading)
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

/// Task progress has the same rendering and accessibility as the circular meter.
public typealias ProgressRing = MeterRing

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
