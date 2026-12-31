// Bloom's table is a single set of tracks even when DataTable builds the rows lazily,
// with ForEach, or erases individual cells. Keep the arithmetic in step with Table.kt.
#if canImport(SwiftUI)
import SwiftUI

struct TableTrack: Equatable, Sendable {
  var width: Tokens.TableWidth?
  var share: CGFloat = 1
  var minimum: CGFloat = 0
  var threshold: CGFloat = 0
  var alignment: Tokens.TableAlign?
  var hugs: Bool { width?.measure == .fit }
}

private struct CellTrack: LayoutValueKey {
  static let defaultValue = TableTrack()
}

struct TableTracks: Equatable, Sendable {
  var columns: [TableTrack] = []
  var fit: [CGFloat] = []
  var inset = false
  var dense = false
  var gutter: CGFloat { inset ? 12 : 0 }
  var horizontal: CGFloat { dense ? 10 : 12 }
  var vertical: CGFloat { dense ? 6 : 10 }

  // First reserve fixed and content-sized columns. Freeze shares that reach their
  // floor and redistribute the remainder. A dropped column consumes no width.
  func widths(in width: CGFloat) -> [CGFloat] {
    var remaining = width
    var sizes = Array(repeating: CGFloat.zero, count: columns.count)
    var flexible: [Int] = []
    for (i, column) in columns.enumerated() where width >= column.threshold {
      let extra = (i == 0 ? gutter : 0)
      switch column.width?.measure {
      case .fit: sizes[i] = (i < fit.count ? fit[i] : 0) + extra
      case .points(let fixed): sizes[i] = max(0, fixed) + extra
      default: flexible.append(i)
      }
      remaining -= sizes[i]
    }
    while !flexible.isEmpty {
      let total = flexible.reduce(CGFloat.zero) { $0 + max(0, columns[$1].share) }
      let unit = max(0, remaining) / (total > 0 ? total : CGFloat(flexible.count))
      let before = flexible.count
      flexible.removeAll { i in
        let share = total > 0 ? max(0, columns[i].share) : 1
        let floor = columns[i].minimum + (i == 0 ? gutter : 0)
        sizes[i] = max(floor, share * unit)
        if sizes[i] > share * unit { remaining -= floor; return true }
        return false
      }
      if flexible.count == before { break }
    }
    return sizes
  }
}

private extension EnvironmentValues {
  @Entry var bloomTable = TableTracks()
}

// A header shares its schema once with the body. Only a table with a fit column
// needs to collect cell measurements. One ordered list per row reduces to maxima.
private struct HeaderColumns: PreferenceKey {
  static let defaultValue: [TableTrack] = []
  static func reduce(value: inout [TableTrack], nextValue: () -> [TableTrack]) { value += nextValue() }
}
private struct NaturalRow: PreferenceKey {
  static let defaultValue: [CGFloat] = []
  static func reduce(value: inout [CGFloat], nextValue: () -> [CGFloat]) { value += nextValue() }
}
private struct WidestCells: PreferenceKey {
  static let defaultValue: [CGFloat] = []
  static func reduce(value: inout [CGFloat], nextValue: () -> [CGFloat]) {
    for (i, width) in nextValue().enumerated() {
      if i < value.count { value[i] = max(value[i], width) } else { value.append(width) }
    }
  }
}

private struct TableLine: Layout {
  let tracks: TableTracks

  private func layout(width: CGFloat, subviews: Subviews, origin: CGPoint? = nil, height: CGFloat = 0) -> CGFloat {
    var schema = tracks
    if schema.columns.isEmpty { schema.columns = subviews.map { $0[CellTrack.self] } }
    let sizes = schema.widths(in: width)
    var start: CGFloat = 0
    var tallest: CGFloat = 0
    for (i, cell) in subviews.enumerated() {
      guard i < sizes.count else {
        if let origin { cell.place(at: origin, proposal: .zero) }
        continue
      }
      let column = schema.columns[i]
      let side = schema.horizontal
      let leading = i == 0 && schema.inset ? schema.gutter : side
      let trailing = i == 0 && schema.inset ? 0 : side
      let room = max(0, sizes[i] - leading - trailing)
      let dropped = width < column.threshold
      let proposal = dropped ? .zero : ProposedViewSize(width: column.hugs ? nil : room, height: nil)
      let measured = cell.sizeThatFits(proposal)
      if !dropped { tallest = max(tallest, measured.height) }
      if let origin {
        let align = cell[CellTrack.self].alignment ?? column.alignment ?? .start
        let offset = max(0, room - measured.width) * (align == .center ? 0.5 : align == .end ? 1 : 0)
        cell.place(at: CGPoint(x: origin.x + start + leading + offset, y: origin.y + height / 2),
                   anchor: .leading, proposal: proposal)
      }
      start += sizes[i]
    }
    return max(schema.dense ? 18 : 20, tallest) + 2 * schema.vertical
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width.flatMap { $0.isFinite ? $0 : nil } ?? subviews.reduce(CGFloat.zero) {
      $0 + $1.sizeThatFits(.unspecified).width + 2 * tracks.horizontal
    }
    return CGSize(width: width, height: layout(width: width, subviews: subviews))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    _ = layout(width: bounds.width, subviews: subviews, origin: bounds.origin, height: bounds.height)
  }
}

public struct Table: View {
  private let content: AnyView
  private var density: Tokens.TableSize = .md
  private var look: Tokens.TableStyle = .table
  private var minimum: CGFloat = 0
  @State private var viewport: CGFloat = 0
  @State private var columns: [TableTrack] = []
  @State private var fit: [CGFloat] = []

  public init(@ViewBuilder content: () -> some View) { self.content = AnyView(content()) }
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    content = feedbackChildren(first, repeat each rest)
  }

  public func size(_ size: Tokens.TableSize) -> Self { var t = self; t.density = size; return t }
  public func style(_ style: Tokens.TableStyle) -> Self { var t = self; t.look = style; return t }
  public func minWidth(_ value: Double) -> Self { var t = self; t.minimum = max(0, value); return t }
  public func minWidth(_ value: Tokens.TableWidth) -> Self { minWidth(value.value) }

  private var rows: some View {
    SwiftUI.VStack(spacing: 0) { content }
      .environment(\.bloomTable, TableTracks(columns: columns, fit: fit, inset: look == .inset, dense: density == .sm))
      .onPreferenceChange(HeaderColumns.self) { columns = $0 }
      .onPreferenceChange(WidestCells.self) { fit = $0 }
      .transformPreference(HeaderColumns.self) { $0 = [] }
      .transformPreference(WidestCells.self) { $0 = [] }
  }

  public var body: some View {
    if minimum > 0 {
      SwiftUI.ScrollView(.horizontal) { rows.frame(width: max(minimum, viewport)) }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { viewport = $0 }
    } else {
      rows
    }
  }
}

private struct TableBand: View {
  let content: AnyView
  let header: Bool
  var selected: Bool?
  @Environment(\.bloomTable) private var tracks
  @Environment(\.bloomPalette) private var palette
  @Environment(\.displayScale) private var scale

  var body: some View {
    let edge = palette.color(BloomColor(.border))
    let fill = palette.rgba(.surfaceFill).mixed(with: palette.rgba(.foreground), palette.scheme == .dark ? 0.1 : 0.05).color
    let inset = tracks.inset ? tracks.gutter : 0
    TableLine(tracks: tracks) { content }
      .backgroundPreferenceValue(NaturalRow.self) { widths in
        SwiftUI.Color.clear.preference(key: WidestCells.self, value: widths)
      }
      .transformPreference(NaturalRow.self) { $0 = [] }
      .background(!tracks.inset && (header || selected == true) ? fill : SwiftUI.Color.clear)
      .overlay(alignment: .bottom) { edge.frame(height: 1 / scale).padding(.leading, inset) }
      .overlay(alignment: .top) { if header && !tracks.inset { edge.frame(height: 1 / scale) } }
      .accessibilityAddTraits(selected == true ? .isSelected : [])
  }
}

public struct TableHeader: View {
  private let content: AnyView
  public init(@ViewBuilder content: () -> some View) { self.content = AnyView(content()) }
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    content = feedbackChildren(first, repeat each rest)
  }
  public var body: some View { TableBand(content: content, header: true) }
}

private struct HasTableRows: PreferenceKey {
  static let defaultValue = false
  static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

public struct TableBody: View {
  private let content: AnyView
  private var empty: AnyView?
  @Environment(\.bloomTable) private var tracks
  @State private var hasRows = true
  public init(@ViewBuilder content: () -> some View) { self.content = AnyView(content()) }
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    content = feedbackChildren(first, repeat each rest)
  }
  public func emptyState(_ view: some View) -> Self { var t = self; t.empty = AnyView(view); return t }
  public func emptyState(_ text: String) -> Self {
    emptyState(Text(text).bloomFont(.body2).bloomForeground(BloomColor(.muted)))
  }
  public func emptyState(_ number: Double) -> Self { emptyState(tableText(number)) }

  public var body: some View {
    SwiftUI.VStack(spacing: 0) {
      content
      if !hasRows, let empty {
        if tracks.inset {
          empty.padding(.horizontal, 12).padding(.vertical, 40).frame(maxWidth: .infinity)
        } else {
          empty.frame(maxWidth: .infinity).frame(height: 160)
        }
      }
    }
    .onPreferenceChange(HasTableRows.self) { hasRows = $0 }
    .transformPreference(HasTableRows.self) { $0 = false }
  }
}

public struct TableRow: View {
  private let content: AnyView
  private var selection: Bool?
  public init(@ViewBuilder content: () -> some View) { self.content = AnyView(content()) }
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    content = feedbackChildren(first, repeat each rest)
  }
  public func selected(_ value: Bool? = true) -> Self { var t = self; t.selection = value; return t }
  public var body: some View {
    TableBand(content: content, header: false, selected: selection)
      .preference(key: HasTableRows.self, value: true)
  }
}

private func tableText(_ number: Double) -> String {
  if let integer = Int(exactly: number) { return String(integer) }
  return String(number)
}

private struct TableBox: View {
  let track: TableTrack
  let header: Bool
  let sorted: Bool
  let content: AnyView
  @Environment(\.bloomTable) private var tracks
  @State private var collapsed = false

  var body: some View {
    let muted = header && !(sorted && tracks.inset)
    content
      .bloomFont(tracks.dense ? 13.0 : 14.0)
      .bloomWeight(.medium)
      .bloomForeground(BloomColor(muted ? .muted : .foreground))
      .frame(minWidth: 0, minHeight: 0)
      .clipped()
      .background {
        if tracks.columns.contains(where: \.hugs) {
          GeometryReader { frame in
            SwiftUI.Color.clear.preference(key: NaturalRow.self, value: [frame.size.width + 2 * tracks.horizontal])
          }
        }
      }
      .onGeometryChange(for: Bool.self) { $0.size.width == 0 } action: { collapsed = $0 }
      .accessibilityHidden(collapsed)
      .layoutValue(key: CellTrack.self, value: track)
  }
}

public struct TableColumn: View {
  private let content: AnyView
  private var leading: AnyView?
  private var label: String?
  private var direction: Tokens.TableSort = .none
  private var action: (() -> Void)?
  private var track = TableTrack()

  public init(_ label: String) { self.init(Text(label).lines(1)) }
  public init(_ number: Double) { self.init(tableText(number)) }
  public init(_ view: some View) { content = AnyView(view) }
  public func width(_ value: Tokens.TableWidth) -> Self { var c = self; c.track.width = value; return c }
  public func width(_ points: Double) -> Self { width(.init(points: points)) }
  public func minWidth(_ value: Tokens.TableWidth) -> Self { minWidth(value.value) }
  public func minWidth(_ value: Double) -> Self { var c = self; c.track.minimum = max(0, value); return c }
  public func hiddenBelow(_ value: Tokens.TableWidth) -> Self { hiddenBelow(value.value) }
  public func hiddenBelow(_ value: Double) -> Self { var c = self; c.track.threshold = value; return c }
  public func share(_ value: Double) -> Self { var c = self; c.track.share = value; return c }
  public func align(_ value: Tokens.TableAlign?) -> Self { var c = self; c.track.alignment = value; return c }
  public func prefix(_ value: some View) -> Self { var c = self; c.leading = AnyView(value); return c }
  public func bloomLabel(_ text: String) -> Self { var c = self; c.label = text; return c }
  public func sort(_ sort: Tokens.TableSort, _ action: @escaping () -> Void) -> Self {
    var c = self; c.direction = sort; c.action = action; return c
  }

  @ViewBuilder private var heading: some View {
    if let label { content.accessibilityLabel(label) } else { content }
  }

  public var body: some View {
    let title = SwiftUI.HStack(spacing: 8) {
      leading
      if let action {
        SwiftUI.Button(action: action) {
          SwiftUI.HStack(spacing: 4) {
            heading
            if direction != .none {
              Icon(direction == .ascending ? .arrowUpS : .arrowDownS).size(24.0).accessibilityHidden(true)
            }
          }
        }.buttonStyle(.plain)
          .accessibilityValue(direction == .none ? "" : direction.rawValue)
      } else {
        heading
      }
    }
    TableBox(track: track, header: true, sorted: direction != .none, content: AnyView(title))
      .accessibilityAddTraits(.isHeader)
      .preference(key: HeaderColumns.self, value: [track])
  }
}

public struct TableCell: View {
  private let content: AnyView
  private var track = TableTrack()

  public init(_ text: String) { self.init(Text(text).lines(1)) }
  public init(_ number: Double) { self.init(tableText(number)) }
  public init(_ view: some View) { content = AnyView(view) }
  public func width(_ value: Tokens.TableWidth) -> Self { var c = self; c.track.width = value; return c }
  public func width(_ points: Double) -> Self { width(.init(points: points)) }
  public func minWidth(_ value: Tokens.TableWidth) -> Self { minWidth(value.value) }
  public func minWidth(_ value: Double) -> Self { var c = self; c.track.minimum = max(0, value); return c }
  public func share(_ value: Double) -> Self { var c = self; c.track.share = value; return c }
  public func align(_ value: Tokens.TableAlign?) -> Self { var c = self; c.track.alignment = value; return c }

  public var body: some View {
    TableBox(track: track, header: false, sorted: false, content: content)
  }
}
#endif
