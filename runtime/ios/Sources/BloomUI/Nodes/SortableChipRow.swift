// `SortableChipRow { SortableChip(…) … }`: a reorderable row of chips, wrapped as a profile's links are, ported from the Kotlin
// runtime (SortableChipRow.kt) and the DOM's `sortable-chip-row.ts`. Press and drag a chip to move it (past a small threshold, so a
// tap still reaches the chip); VoiceOver's "Move … earlier / later" actions move it by one. Only the order changes: the app keeps
// the chips' data and draws them again in the order `onReorder` gives it.
//
// The chips (`SortableChip`, Feedback.swift) find the row through the environment: each reports its key and its box in the row,
// lifts while it is dragged (0.85 opaque, over the others) and follows the finger; on release it takes the place of the chip whose
// centre is nearest its own.
#if canImport(SwiftUI)
import SwiftUI

/// Points of travel before a press becomes a drag, so a tap still reaches the chip.
let bloomSortableDragThreshold = 6.0
/// The gap between chips, across and down.
let bloomSortableGap = 8.0

/// The index of the box whose centre is nearest `point`; `0` for no boxes (SortableChipRow.kt's `nearestChipIndex`).
func bloomNearestChipIndex(_ rects: [CGRect], _ point: CGPoint) -> Int {
  var best = 0
  var bestDistance = CGFloat.infinity
  for (index, rect) in rects.enumerated() {
    let dx = rect.midX - point.x
    let dy = rect.midY - point.y
    let distance = dx * dx + dy * dy
    if distance < bestDistance {
      bestDistance = distance
      best = index
    }
  }
  return best
}

/// A copy of `list` with the item at `from` moved to `to` (clamped into range); an out-of-range `from` leaves it unchanged.
func bloomMoveItem<T>(_ list: [T], from: Int, to: Int) -> [T] {
  var next = list
  guard !list.isEmpty, from >= 0, from < list.count else { return next }
  let target = min(max(to, 0), list.count - 1)
  guard target != from else { return next }
  next.insert(next.remove(at: from), at: target)
  return next
}

/// What a row's chips share: the keys and boxes they last reported, the drag in flight, and the row's callbacks.
@MainActor final class BloomSortableRowState: ObservableObject {
  @Published var dragKey: String?
  @Published var drag: CGSize = .zero
  var keys: [String] = []
  var rects: [CGRect] = []
  /// The order and boxes when the drag began (the dragged chip's own box moves with it).
  var startKeys: [String] = []
  var startRects: [CGRect] = []
  var over = 0
  var disabled = false
  var onReorder: (([String]) -> Void)?
  var onDragChange: ((Bool) -> Void)?

  func commit(_ keys: [String], from: Int, to: Int) {
    guard from >= 0, to != from else { return }
    onReorder?(bloomMoveItem(keys, from: from, to: to))
  }

  func moveBy(_ key: String, _ delta: Int) {
    guard !disabled, let from = keys.firstIndex(of: key) else { return }
    let to = from + delta
    guard to >= 0, to < keys.count else { return }
    commit(keys, from: from, to: to)
  }

  func begin(_ key: String) {
    startKeys = keys
    startRects = rects
    over = keys.firstIndex(of: key) ?? 0
    dragKey = key
    onDragChange?(true)
  }

  func move(_ key: String, by translation: CGSize) {
    drag = translation
    if let index = startKeys.firstIndex(of: key), index < startRects.count {
      let origin = startRects[index]
      over = bloomNearestChipIndex(startRects, CGPoint(x: origin.midX + translation.width, y: origin.midY + translation.height))
    }
  }

  func end(_ key: String) {
    let from = startKeys.firstIndex(of: key) ?? -1
    dragKey = nil
    drag = .zero
    commit(startKeys, from: from, to: over)
    onDragChange?(false)
  }
}

private struct BloomSortableRowKey: EnvironmentKey {
  static var defaultValue: BloomSortableRowState? { nil }
}

extension EnvironmentValues {
  var bloomSortableRow: BloomSortableRowState? {
    get { self[BloomSortableRowKey.self] }
    set { self[BloomSortableRowKey.self] = newValue }
  }
}

/// A chip's key and box in the row's space, in the order the row draws them.
struct BloomSortableChipFrame: Equatable {
  let key: String
  let rect: CGRect
}

struct BloomSortableChipFrames: PreferenceKey {
  static var defaultValue: [BloomSortableChipFrame] { [] }
  static func reduce(value: inout [BloomSortableChipFrame], nextValue: () -> [BloomSortableChipFrame]) {
    value.append(contentsOf: nextValue())
  }
}

enum BloomSortableSpace {
  static let name = "bloom.sortableChipRow"
}

/// `SortableChipRow { … }.onReorder { keys in … }`: the chips in the screen's order, side by side and wrapped 8 apart, each line
/// centred on its tallest chip, then `.trailing(view)` (an add control, not part of the order). `.onDragChange` hears a drag begin
/// and end (a parent holds its scroll); `.disabled` stops the drag and the actions.
public struct SortableChipRow<Content: View>: View {
  let content: Content
  var reorder: (([String]) -> Void)?
  var dragChange: ((Bool) -> Void)?
  var trailingView: AnyView?
  var isDisabled = false
  @StateObject private var state = BloomSortableRowState()

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    let row = state
    let _ = configure(row)
    BloomSortableFlowLayout(gap: CGFloat(bloomSortableGap)) {
      content
      if let trailingView { trailingView }
    }
    .coordinateSpace(name: BloomSortableSpace.name)
    .onPreferenceChange(BloomSortableChipFrames.self) { frames in
      MainActor.assumeIsolated {
        row.keys = frames.map(\.key)
        row.rects = frames.map(\.rect)
      }
    }
    .environment(\.bloomSortableRow, row)
  }

  private func configure(_ row: BloomSortableRowState) {
    row.onReorder = reorder
    row.onDragChange = dragChange
    row.disabled = isDisabled
  }

  /// `.onReorder { keys in … }`: the chips' keys in their new order.
  public func onReorder(_ action: @escaping ([String]) -> Void) -> Self { var r = self; r.reorder = action; return r }
  /// `.onDragChange { dragging in … }`: a drag begins (`true`) and ends (`false`).
  public func onDragChange(_ action: @escaping (Bool) -> Void) -> Self { var r = self; r.dragChange = action; return r }
  /// `.trailing(view)`: drawn after the chips, not part of the order.
  public func trailing<V: View>(_ view: V) -> Self { var r = self; r.trailingView = AnyView(view); return r }
  public func trailing<V: View>(@ViewBuilder _ view: () -> V) -> Self { trailing(view()) }
  /// `.disabled(true)`: no drag, no actions.
  public func bloomDisabled(_ value: Bool = true) -> Self { var r = self; r.isDisabled = value; return r }
}

/// What `SortableChip` adds to its chip inside a row (nothing outside one): its key and box reported to the row, the drag and the
/// accessibility actions.
struct BloomSortableChipHook: ViewModifier {
  let key: String
  let label: String
  @Environment(\.bloomSortableRow) private var row

  func body(content: Content) -> some View {
    if let row {
      content.modifier(BloomSortableChipDrag(row: row, key: key, label: label))
    } else {
      content
    }
  }
}

private struct BloomSortableChipDrag: ViewModifier {
  @ObservedObject var row: BloomSortableRowState
  let key: String
  let label: String

  func body(content: Content) -> some View {
    let dragging = row.dragKey == key
    let disabled = row.disabled
    content
      .background {
        GeometryReader { proxy in
          SwiftUI.Color.clear.preference(
            key: BloomSortableChipFrames.self,
            value: [BloomSortableChipFrame(key: key, rect: proxy.frame(in: .named(BloomSortableSpace.name)))]
          )
        }
      }
      .offset(dragging ? row.drag : .zero)
      .opacity(dragging ? 0.85 : 1)
      .highPriorityGesture(
        DragGesture(minimumDistance: CGFloat(bloomSortableDragThreshold), coordinateSpace: .named(BloomSortableSpace.name))
          .onChanged { value in
            if row.dragKey != key { row.begin(key) }
            row.move(key, by: value.translation)
          }
          .onEnded { _ in
            if row.dragKey == key { row.end(key) }
          },
        including: disabled ? .subviews : .all
      )
      .accessibilityActions {
        if !disabled {
          SwiftUI.Button("Move \(label) earlier") { row.moveBy(key, -1) }
          SwiftUI.Button("Move \(label) later") { row.moveBy(key, 1) }
        }
      }
      .zIndex(dragging ? 10 : 0)
  }
}

/// A greedy wrap, each line centred on its tallest view (SortableChipRow.kt's `Layout`).
struct BloomSortableFlowLayout: Layout {
  let gap: CGFloat

  struct Placement {
    var origins: [CGPoint] = []
    var size: CGSize = .zero
  }

  static func place(_ sizes: [CGSize], width available: CGFloat?, gap: CGFloat) -> Placement {
    let limit = available ?? .infinity
    var lineOf: [Int] = []
    var lineHeights: [CGFloat] = []
    var lineWidths: [CGFloat] = []
    var cursor: CGFloat = 0
    for size in sizes {
      if lineHeights.isEmpty || cursor + gap + size.width > limit {
        lineHeights.append(0)
        lineWidths.append(0)
        cursor = size.width
      } else {
        cursor += gap + size.width
      }
      let line = lineHeights.count - 1
      lineOf.append(line)
      lineWidths[line] = cursor
      lineHeights[line] = max(lineHeights[line], size.height)
    }
    var tops: [CGFloat] = Array(repeating: 0, count: lineHeights.count)
    for l in tops.indices.dropFirst() { tops[l] = tops[l - 1] + lineHeights[l - 1] + gap }
    var origins: [CGPoint] = []
    var x: CGFloat = 0
    var line = -1
    for (i, size) in sizes.enumerated() {
      if lineOf[i] != line {
        line = lineOf[i]
        x = 0
      }
      origins.append(CGPoint(x: x, y: tops[line] + (lineHeights[line] - size.height) / 2))
      x += size.width + gap
    }
    let total = lineHeights.reduce(0, +) + gap * CGFloat(max(0, lineHeights.count - 1))
    let width = available ?? (lineWidths.max() ?? 0)
    return Placement(origins: origins, size: CGSize(width: width, height: total))
  }

  private func sizes(_ proposal: ProposedViewSize, _ subviews: Subviews) -> (CGFloat?, [CGSize]) {
    let available = proposal.width.flatMap { $0.isFinite ? $0 : nil }
    let sizes = subviews.map { $0.sizeThatFits(ProposedViewSize(width: available, height: nil)) }
    return (available, sizes)
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let (available, sizes) = sizes(proposal, subviews)
    return Self.place(sizes, width: available, gap: gap).size
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let (_, sizes) = sizes(ProposedViewSize(width: bounds.width, height: nil), subviews)
    let placement = Self.place(sizes, width: bounds.width, gap: gap)
    for (i, subview) in subviews.enumerated() {
      subview.place(
        at: CGPoint(x: bounds.minX + placement.origins[i].x, y: bounds.minY + placement.origins[i].y),
        anchor: .topLeading,
        proposal: ProposedViewSize(sizes[i]))
    }
  }
}
#endif
