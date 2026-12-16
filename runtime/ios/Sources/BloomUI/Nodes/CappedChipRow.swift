#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// How many leading pills of `widths` to show: all when they fit on `maxLines`, else the most that fit with the "+N" pill
/// (`more`) after them (Display.kt's `visibleChipCount`).
func visibleChipCount(_ widths: [CGFloat], more: CGFloat, available: CGFloat, gap: CGFloat, maxLines: Int) -> Int {
  func fits(_ count: Int, extra: CGFloat?) -> Bool {
    var lines = 1
    var cursor: CGFloat = 0
    let total = extra == nil ? count : count + 1
    for i in 0..<total {
      let width = i < count ? widths[i] : (extra ?? 0)
      if cursor == 0 {
        cursor = width
      } else if cursor + gap + width <= available {
        cursor += gap + width
      } else {
        lines += 1
        if lines > maxLines { return false }
        cursor = width
      }
    }
    return true
  }
  if fits(widths.count, extra: nil) { return widths.count }
  for shown in stride(from: widths.count - 1, through: 0, by: -1) where fits(shown, extra: more) {
    return shown
  }
  return 0
}

/// What a layout pass decided: the pills it left out (the "+N" pill's count, read back after the pass).
final class ChipRowCount: @unchecked Sendable {
  var hidden = 0
}

/// The row's layout: a greedy wrap of the leading pills that fit on `lines`, the "+N" pill (the last subview) after them, the
/// others placed nowhere at no size.
struct CappedChipLayout: Layout {
  let lines: Int
  let gap: CGFloat
  let expanded: Bool
  let count: ChipRowCount

  private func plan(_ width: CGFloat, _ subviews: Subviews) -> (rows: [[Int]], sizes: [CGSize]) {
    let sizes = subviews.map { $0.sizeThatFits(ProposedViewSize(width: width, height: nil)) }
    let n = subviews.count - 1
    guard n >= 0 else { return ([], sizes) }
    let widths = sizes.prefix(n).map { min($0.width, width) }
    let shown = expanded ? n : visibleChipCount(Array(widths), more: sizes[n].width, available: width, gap: gap, maxLines: lines)
    count.hidden = n - shown
    var placed = Array(0..<shown)
    if shown < n { placed.append(n) }
    var rows: [[Int]] = []
    var cursor: CGFloat = 0
    for i in placed {
      let w = min(sizes[i].width, width)
      if rows.isEmpty || cursor + gap + w > width {
        rows.append([i])
        cursor = w
      } else {
        rows[rows.count - 1].append(i)
        cursor += gap + w
      }
    }
    return (rows, sizes)
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width ?? .infinity
    let (rows, sizes) = plan(width, subviews)
    var height: CGFloat = 0
    var used: CGFloat = 0
    for (index, row) in rows.enumerated() {
      var tallest: CGFloat = 0
      var across: CGFloat = 0
      for (k, i) in row.enumerated() {
        tallest = max(tallest, sizes[i].height)
        across += min(sizes[i].width, width) + (k > 0 ? gap : 0)
      }
      height += tallest + (index > 0 ? gap : 0)
      used = max(used, across)
    }
    return CGSize(width: proposal.width ?? used, height: height)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let (rows, sizes) = plan(bounds.width, subviews)
    var shown = Set<Int>()
    var y = bounds.minY
    for row in rows {
      let height = row.map { sizes[$0].height }.max() ?? 0
      var x = bounds.minX
      for i in row {
        let w = min(sizes[i].width, bounds.width)
        subviews[i].place(at: CGPoint(x: x, y: y + (height - sizes[i].height) / 2), proposal: ProposedViewSize(width: w, height: sizes[i].height))
        shown.insert(i)
        x += w + gap
      }
      y += height + gap
    }
    for i in subviews.indices where !shown.contains(i) {
      subviews[i].place(at: CGPoint(x: -10_000, y: -10_000), proposal: .zero)
    }
  }
}

/// `CappedChipRow { Chip(…) … }`: a wrapping row of pills that holds to `lines` (two by default), a trailing "+N" pill for what
/// does not fit; pressing it shows the rest, for good (Display.kt's `CappedChipRow`).
public struct CappedChipRow<Content: View>: View {
  private let content: Content
  private var lineCount = 2
  private var gap: CGFloat = 8
  @State private var expanded = false
  @State private var hidden = 0
  @State private var count = ChipRowCount()

  public init(@ViewBuilder _ content: () -> Content) { self.content = content() }

  public var body: some View {
    CappedChipLayout(lines: lineCount, gap: gap, expanded: expanded, count: count) {
      content
      Chip("+\(hidden)")
        .style(.subtle)
        .size(.md)
        .bloomLabel(String.common(.showCountMore, args: ["count": "\(hidden)"]))
        .bloomOnPress { expanded = true }
    }
    .onGeometryChange(for: CGSize.self) { $0.size } action: { _ in
      if hidden != count.hidden { hidden = count.hidden }
    }
    .task { if hidden != count.hidden { hidden = count.hidden } }
  }

  /// `.lines(3)`: the lines the pills hold to before the "+N" pill.
  public func lines(_ value: Int) -> Self { var r = self; r.lineCount = value; return r }
  /// `.spacing(.xs)`: the gap between pills, across and down.
  public func spacing(_ value: Tokens.Space) -> Self { var r = self; r.gap = CGFloat(value.value); return r }
}
#endif
