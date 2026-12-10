// BloomUI's `Deck` on SwiftUI (ADR 0009), as Android's `Deck.kt` and the DOM's `deck.ts` draw it: the few nodes the `.bloom` module
// cannot say with layout alone (Mention's columns on a wide screen).
//
// - `DeckRow`: the panels side by side, `gap` apart and `gap` from the top and bottom; wider than the window, the row scrolls across.
//   `.revealPanel(id, key)` scrolls that panel into view once per key.
// - `DeckPanel`: a column of the row at `.panelWidth(w)` within `.resizeRange`; `.panelGrow()` takes its share of the room left, up to the widest.
// - `DeckPart`: one card of a column (the shared card, clipped, no shadow), sharing the column by `.partWeight(n)`.
// - `DeckSeparator`, `DeckPartSeparator`: the strip 20 across the gap after a panel, or the gap between the two cards of one: a drag resizes,
//   and its result is handed back (`onResize(width)`, `onResizePair(before, after)`).
// - `DeckHandle`: the grip that moves a panel: a drag lands it in the slot nearest where it is let go, and assistive technology's actions move
//   it one place or to an end; `.onMove(index)` receives the place.
// - `DeckAdd`: the slot at the row's end edge (the app's "add a panel"), out of the flow, shown while it is hovered or focused.
//
// Nothing is measured except by the layout itself: the row and the column place what the state says and record where (`DeckRowMetrics`,
// `DeckPanelMetrics`), and a gesture reads that record when it ends and hands its result back for the state.
#if canImport(SwiftUI)
import SwiftUI

// MARK: - Shared state

/// The row's order and sizes as its last layout placed them: what a gesture reads when it ends.
final class DeckRowMetrics: @unchecked Sendable {
  /// The panels a grip can move, in order (a fixed one, `.panelGrow(false)`, is never moved).
  var movable: [String] = []
  var widths: [String: Double] = [:]
  var starts: [String: Double] = [:]
  /// The panel before each separator (by the separator's key).
  var before: [UUID: String] = [:]
}

/// One column's cards as its last layout placed them: the two heights on each side of each separator (by the separator's key).
final class DeckPanelMetrics: @unchecked Sendable {
  var pairs: [UUID: (Double, Double)] = [:]
}

/// What a child of the row or of a column is, for their layouts.
enum DeckSlot {
  case panel(id: String?, width: Double, low: Double, high: Double, grow: Bool)
  case separator(UUID)
  case add
  case part(weight: Double, minHeight: Double)
  case partSeparator(UUID)
}

struct DeckSlotKey: LayoutValueKey {
  static let defaultValue: DeckSlot? = nil
}

private struct DeckRowMetricsKey: EnvironmentKey { static let defaultValue: DeckRowMetrics? = nil }
private struct DeckPanelMetricsKey: EnvironmentKey { static let defaultValue: DeckPanelMetrics? = nil }
private struct DeckPanelIdKey: EnvironmentKey { static let defaultValue: String? = nil }
private struct DeckGapKey: EnvironmentKey { static let defaultValue = 8.0 }
private struct DeckRadiusKey: EnvironmentKey { static let defaultValue = 28.0 }
private struct DeckPlainKey: EnvironmentKey { static let defaultValue = false }

extension EnvironmentValues {
  var bloomDeckRow: DeckRowMetrics? {
    get { self[DeckRowMetricsKey.self] }
    set { self[DeckRowMetricsKey.self] = newValue }
  }
  var bloomDeckPanel: DeckPanelMetrics? {
    get { self[DeckPanelMetricsKey.self] }
    set { self[DeckPanelMetricsKey.self] = newValue }
  }
  /// The panel a view is drawn in (a `DeckHandle` without `.panelId` moves it).
  var bloomDeckPanelId: String? {
    get { self[DeckPanelIdKey.self] }
    set { self[DeckPanelIdKey.self] = newValue }
  }
  /// The room between the panels and the cards' corner (`.deckGap`, `.deckRadius`: `--bl-panel-gap`, `--bl-panel-radius`).
  var bloomDeckGap: Double {
    get { self[DeckGapKey.self] }
    set { self[DeckGapKey.self] = newValue }
  }
  var bloomDeckRadius: Double {
    get { self[DeckRadiusKey.self] }
    set { self[DeckRadiusKey.self] = newValue }
  }
  /// `.deckAppearance(.plain)`: the cards' fill is off.
  var bloomDeckPlain: Bool {
    get { self[DeckPlainKey.self] }
    set { self[DeckPlainKey.self] = newValue }
  }
}

/// The deck's pure geometry (Android's `DeckRow` measure, the separators' results, the grip's landing slot).
enum DeckGeometry {
  /// The separator's strip across the gap.
  static let separatorWidth = 20.0

  /// Each panel's width: its own within its range, the room the viewport leaves shared by the panels that grow, each up to its widest.
  static func widths(_ panels: [(width: Double, low: Double, high: Double, grow: Bool)], viewport: Double, gap: Double) -> [Double] {
    var widths = panels.map { min(max($0.width, $0.low), $0.high) }
    var left = viewport - (widths.reduce(0, +) + gap * Double(panels.count))
    var growing = panels.indices.filter { panels[$0].grow }
    while left > 0.5 && !growing.isEmpty {
      let share = left / Double(growing.count)
      let capped = growing.filter { widths[$0] + share > panels[$0].high }
      if capped.isEmpty {
        for i in growing { widths[i] += share }
        left = 0
      } else {
        for i in capped {
          left -= panels[i].high - widths[i]
          widths[i] = panels[i].high
        }
        growing.removeAll { capped.contains($0) }
      }
    }
    return widths
  }

  /// A separator let go after a drag of `dx` from a panel `start` wide: the panel's width within its range.
  static func resized(start: Double, dx: Double, low: Double, high: Double) -> Double { min(max(start + dx, low), high) }

  /// A card separator let go after a drag of `dy` between cards `a` and `b` tall: their heights, the total kept.
  static func resizedPair(a: Double, b: Double, dy: Double) -> (Double, Double) {
    let total = a + b
    let first = min(max(a + dy, 0), total)
    return (first, total - first)
  }

  /// The slot a panel lands in, its centre carried `dx` from where it was: the movable panel whose centre is nearest.
  static func landing(of id: String, dx: Double, order: [String], starts: [String: Double], widths: [String: Double]) -> Int? {
    guard let from = order.firstIndex(of: id) else { return nil }
    let centre = (starts[id] ?? 0) + (widths[id] ?? 0) / 2 + dx
    var nearest = from
    var best = Double.greatestFiniteMagnitude
    for (i, other) in order.enumerated() {
      let d = abs((starts[other] ?? 0) + (widths[other] ?? 0) / 2 - centre)
      if d < best {
        best = d
        nearest = i
      }
    }
    return nearest
  }
}

// MARK: - DeckRow

public struct DeckRow<Content: View>: View {
  let content: Content
  var gap = 8.0
  var radius = 28.0
  var reveal: (id: String?, key: String?)?
  var label: String?
  @State private var metrics = DeckRowMetrics()

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public func deckGap(_ points: Double) -> Self { var r = self; r.gap = points; return r }
  public func deckRadius(_ points: Double) -> Self { var r = self; r.radius = points; return r }
  /// `.revealPanel(id, key)`: once per key, the panel is scrolled into view.
  public func revealPanel(_ id: String?, _ key: String?) -> Self { var r = self; r.reveal = (id, key); return r }
  public func bloomLabel(_ text: String) -> Self { var r = self; r.label = text; return r }

  public var body: some View {
    GeometryReader { proxy in
      ScrollViewReader { scroller in
        SwiftUI.ScrollView(.horizontal) {
          DeckRowLayout(viewport: Double(proxy.size.width), height: Double(proxy.size.height), gap: gap, metrics: metrics) { content }
        }
        .scrollIndicators(.hidden)
        .task(id: reveal?.key) {
          guard let id = reveal?.id, reveal?.key != nil else { return }
          withAnimation { scroller.scrollTo(id) }
        }
      }
    }
    .environment(\.bloomDeckRow, metrics)
    .environment(\.bloomDeckGap, gap)
    .environment(\.bloomDeckRadius, radius)
    .accessibilityElement(children: .contain)
    .accessibilityLabel(label ?? "")
  }
}

struct DeckRowLayout: Layout {
  let viewport: Double
  let height: Double
  let gap: Double
  let metrics: DeckRowMetrics

  private struct Plan {
    var xs: [Double]
    var sizes: [CGSize]
    var width: Double
  }

  private func plan(_ subviews: Subviews) -> Plan {
    let slots = subviews.map { $0[DeckSlotKey.self] }
    let panelHeight = max(0, height - 2 * gap)
    var panels: [(width: Double, low: Double, high: Double, grow: Bool)] = []
    var panelIndex: [Int: Int] = [:]
    for (i, slot) in slots.enumerated() {
      if case let .panel(_, width, low, high, grow) = slot {
        panelIndex[i] = panels.count
        panels.append((width, low, high, grow))
      }
    }
    let widths = DeckGeometry.widths(panels, viewport: viewport, gap: gap)
    var xs = [Double](repeating: 0, count: subviews.count)
    var sizes = [CGSize](repeating: .zero, count: subviews.count)
    var x = 0.0
    var first = true
    var lastPanel: String?
    var movable: [String] = []
    metrics.widths.removeAll()
    metrics.starts.removeAll()
    metrics.before.removeAll()
    for (i, slot) in slots.enumerated() {
      switch slot {
      case let .panel(id, _, _, _, grow):
        if !first { x += gap }
        first = false
        let width = widths[panelIndex[i] ?? 0]
        xs[i] = x
        sizes[i] = CGSize(width: width, height: panelHeight)
        if let id {
          metrics.widths[id] = width
          metrics.starts[id] = x
          lastPanel = id
          if grow { movable.append(id) }
        }
        x += width
      case let .separator(key):
        xs[i] = x + gap / 2 - DeckGeometry.separatorWidth / 2
        sizes[i] = CGSize(width: DeckGeometry.separatorWidth, height: panelHeight)
        if let lastPanel { metrics.before[key] = lastPanel }
      default:
        sizes[i] = subviews[i].sizeThatFits(ProposedViewSize(width: nil, height: height))
      }
    }
    metrics.movable = movable
    return Plan(xs: xs, sizes: sizes, width: max(viewport, x + gap))
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    CGSize(width: plan(subviews).width, height: height)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let plan = plan(subviews)
    for (i, subview) in subviews.enumerated() {
      let size = plan.sizes[i]
      let point: CGPoint
      switch subview[DeckSlotKey.self] {
      case .panel, .separator:
        point = CGPoint(x: bounds.minX + plan.xs[i], y: bounds.minY + gap)
      case .add:
        // The add slot sits at the row's end edge, out of the flow.
        point = CGPoint(x: bounds.minX + plan.width - size.width, y: bounds.minY + gap)
      default:
        point = bounds.origin
      }
      subview.place(at: point, anchor: .topLeading, proposal: ProposedViewSize(size))
    }
  }
}

// MARK: - DeckPanel and DeckPart

public struct DeckPanel<Content: View>: View {
  let content: Content
  var panelId: String?
  var width = 390.0
  var low = 0.0
  var high = Double.infinity
  var grow = false
  var active = false
  var appearance: String?
  var label: String?
  @State private var metrics = DeckPanelMetrics()
  @Environment(\.bloomDeckGap) private var gap

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public func panelId(_ id: String) -> Self { var p = self; p.panelId = id; return p }
  public func panelWidth(_ points: Double) -> Self { var p = self; p.width = points; return p }
  public func panelGrow(_ value: Bool = true) -> Self { var p = self; p.grow = value; return p }
  public func resizeRange(_ low: Double, _ high: Double) -> Self { var p = self; p.low = low; p.high = high; return p }
  public func deckActive(_ value: Bool = true) -> Self { var p = self; p.active = value; return p }
  public func deckAppearance(_ value: String) -> Self { var p = self; p.appearance = value; return p }
  public func bloomLabel(_ text: String) -> Self { var p = self; p.label = text; return p }

  public var body: some View {
    DeckPanelLayout(metrics: metrics) { content }
      .environment(\.bloomDeckPanel, metrics)
      .environment(\.bloomDeckPanelId, panelId)
      .environment(\.bloomDeckPlain, appearance == "plain")
      .accessibilityElement(children: .contain)
      .accessibilityLabel(label ?? "")
      .id(panelId)
      .layoutValue(key: DeckSlotKey.self, value: .panel(id: panelId, width: width, low: low, high: high, grow: grow))
  }
}

/// A column's cards: each separator at its own height, the room left shared by the cards' weights, each at least its least height.
struct DeckPanelLayout: Layout {
  let metrics: DeckPanelMetrics

  private func heights(_ subviews: Subviews, width: Double?, height: Double) -> [Double] {
    let slots = subviews.map { $0[DeckSlotKey.self] }
    var heights = [Double](repeating: 0, count: subviews.count)
    var fixed = 0.0
    var weights = 0.0
    for (i, slot) in slots.enumerated() {
      if case let .part(weight, _) = slot {
        weights += max(0.01, weight)
      } else {
        heights[i] = Double(subviews[i].sizeThatFits(ProposedViewSize(width: width.map { CGFloat($0) }, height: nil)).height)
        fixed += heights[i]
      }
    }
    let room = max(0, height - fixed)
    for (i, slot) in slots.enumerated() {
      if case let .part(weight, least) = slot {
        heights[i] = max(least, weights > 0 ? room * max(0.01, weight) / weights : 0)
      }
    }
    return heights
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width.map { Double($0) }
    let height = proposal.height.map { Double($0) } ?? heights(subviews, width: width, height: 0).reduce(0, +)
    return CGSize(width: width ?? 0, height: height)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let heights = heights(subviews, width: Double(bounds.width), height: Double(bounds.height))
    let slots = subviews.map { $0[DeckSlotKey.self] }
    var y = Double(bounds.minY)
    var pairs: [UUID: (Double, Double)] = [:]
    for (i, subview) in subviews.enumerated() {
      subview.place(at: CGPoint(x: bounds.minX, y: y), anchor: .topLeading, proposal: ProposedViewSize(width: bounds.width, height: heights[i]))
      y += heights[i]
      if case let .partSeparator(key) = slots[i] {
        // The card before it is the last one placed before it; the one after, the next.
        let before = slots[..<i].indices.last { if case .part = slots[$0] { true } else { false } }
        let after = slots[(i + 1)...].indices.first { if case .part = slots[$0] { true } else { false } }
        pairs[key] = (before.map { heights[$0] } ?? 0, after.map { heights[$0] } ?? 0)
      }
    }
    metrics.pairs = pairs
  }
}

public struct DeckPart<Content: View>: View {
  let content: Content
  var panelId: String?
  var weight = 1.0
  var transient = false
  @Environment(\.bloomDeckRadius) private var radius
  @Environment(\.bloomDeckPlain) private var plain
  @Environment(\.bloomPalette) private var palette

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public func panelId(_ id: String) -> Self { var p = self; p.panelId = id; return p }
  public func partWeight(_ value: Double) -> Self { var p = self; p.weight = value; return p }
  public func partTransient(_ value: Bool = true) -> Self { var p = self; p.transient = value; return p }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: CGFloat(radius), style: .continuous)
    // The shared card on the page: the card colour, no shadow and no rim, its content clipped to its corner.
    SwiftUI.VStack(spacing: 0) { content }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
      .background { if !plain { shape.fill(palette.color(BloomColor(.card))) } }
      .clipShape(shape)
      .layoutValue(key: DeckSlotKey.self, value: .part(weight: weight, minHeight: transient ? 128 : 224))
  }
}

// MARK: - Separators

/// The grip a separator shows: 15 by 25 across (25 by 15 for a card's), radius 4, a hairline.
private struct DeckSeparatorGrip: View {
  let vertical: Bool
  let shown: Bool
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 4, style: .circular)
    shape.fill(palette.color(BloomColor(.background)))
      .overlay(shape.strokeBorder(palette.color(BloomColor(.border)), lineWidth: 0.5))
      .frame(width: vertical ? 15 : 25, height: vertical ? 25 : 15)
      .opacity(shown ? 1 : 0)
  }
}

public struct DeckSeparator: View {
  var low = 0.0
  var high = Double.infinity
  var onResize: ((Double) -> Void)?
  var label: String?
  @State private var key = UUID()
  @State private var hovered = false
  @FocusState private var focused: Bool
  @Environment(\.bloomDeckRow) private var row

  public init() {}

  public func resizeRange(_ low: Double, _ high: Double) -> Self { var s = self; s.low = low; s.high = high; return s }
  public func onResize(_ action: @escaping (Double) -> Void) -> Self { var s = self; s.onResize = action; return s }
  public func bloomLabel(_ text: String) -> Self { var s = self; s.label = text; return s }

  public var body: some View {
    DeckSeparatorGrip(vertical: true, shown: hovered || focused)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .contentShape(Rectangle())
      .onHover { hovered = $0 }
      .focusable()
      .focused($focused)
      .gesture(
        DragGesture(minimumDistance: 2)
          .onEnded { value in
            let start = row?.before[key].flatMap { row?.widths[$0] } ?? 0
            onResize?(DeckGeometry.resized(start: start, dx: Double(value.translation.width), low: low, high: high))
          }
      )
      .accessibilityLabel(label ?? "")
      .layoutValue(key: DeckSlotKey.self, value: .separator(key))
  }
}

public struct DeckPartSeparator: View {
  var onResizePair: ((Double, Double) -> Void)?
  var label: String?
  @State private var key = UUID()
  @State private var hovered = false
  @Environment(\.bloomDeckPanel) private var panel
  @Environment(\.bloomDeckGap) private var gap

  public init() {}

  public func onResizePair(_ action: @escaping (Double, Double) -> Void) -> Self { var s = self; s.onResizePair = action; return s }
  public func bloomLabel(_ text: String) -> Self { var s = self; s.label = text; return s }

  public var body: some View {
    DeckSeparatorGrip(vertical: false, shown: hovered)
      .frame(maxWidth: .infinity)
      .frame(height: CGFloat(gap))
      .contentShape(Rectangle())
      .onHover { hovered = $0 }
      .gesture(
        DragGesture(minimumDistance: 2)
          .onEnded { value in
            let (a, b) = panel?.pairs[key] ?? (0, 0)
            let (first, second) = DeckGeometry.resizedPair(a: a, b: b, dy: Double(value.translation.height))
            onResizePair?(first, second)
          }
      )
      .accessibilityLabel(label ?? "")
      .layoutValue(key: DeckSlotKey.self, value: .partSeparator(key))
  }
}

// MARK: - DeckHandle and DeckAdd

public struct DeckHandle: View {
  var panelId: String?
  var label: String?
  var onMove: ((Int) -> Void)?
  @Environment(\.bloomDeckRow) private var row
  @Environment(\.bloomDeckPanelId) private var drawnIn

  /// The grip's six dots, the DOM's own (`deck.ts`'s `DeckHandle`), in a 24 box.
  static let grip = Glyph(
    name: "DeckGrip",
    paths: ["M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-2 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10-14a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-2 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm2 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z"],
    width: 24, height: 24, strokeWidth: nil, cap: .butt, join: .miter)

  public init() {}

  public func panelId(_ id: String) -> Self { var h = self; h.panelId = id; return h }
  public func onMove(_ action: @escaping (Int) -> Void) -> Self { var h = self; h.onMove = action; return h }
  public func bloomLabel(_ text: String) -> Self { var h = self; h.label = text; return h }

  private var id: String? { panelId ?? drawnIn }

  /// The panel's place among the movable ones, and how many there are.
  private func place() -> (from: Int, count: Int)? {
    guard let id, let order = row?.movable, let from = order.firstIndex(of: id) else { return nil }
    return (from, order.count)
  }

  private func move(to index: Int) {
    guard let (from, count) = place() else { return }
    let next = min(max(index, 0), count - 1)
    if next != from { onMove?(next) }
  }

  public var body: some View {
    Icon(Self.grip)
      .size(18)
      .bloomForeground(BloomColor(.muted))
      .frame(width: 32, height: 32)
      .contentShape(Rectangle())
      .gesture(
        DragGesture(minimumDistance: 2)
          .onEnded { value in
            // Let go, the panel lands in the slot nearest where its centre was carried.
            guard let id, let row,
                  let slot = DeckGeometry.landing(of: id, dx: Double(value.translation.width), order: row.movable, starts: row.starts, widths: row.widths)
            else { return }
            move(to: slot)
          }
      )
      .accessibilityElement()
      .accessibilityLabel(label ?? "")
      .accessibilityAction(named: "Move left") { if let p = place() { move(to: p.from - 1) } }
      .accessibilityAction(named: "Move right") { if let p = place() { move(to: p.from + 1) } }
      .accessibilityAction(named: "Move to start") { move(to: 0) }
      .accessibilityAction(named: "Move to end") { if let p = place() { move(to: p.count - 1) } }
  }
}

public struct DeckAdd<Content: View>: View {
  let content: Content
  @State private var hovered = false
  @FocusState private var focused: Bool

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    // The strip it sits in, 64 wide and 96 high; its child shows while the pointer or the focus is on it.
    content
      .opacity(hovered || focused ? 1 : 0)
      .frame(width: 64, height: 96)
      .contentShape(Rectangle())
      .onHover { hovered = $0 }
      .focusable()
      .focused($focused)
      .layoutValue(key: DeckSlotKey.self, value: .add)
  }
}
#endif
