// `Grid { … }` / `Grid(cells…)`: Bloom's `ResponsiveGrid` on SwiftUI, ported from the Kotlin runtime (ResponsiveGrid.kt,
// GridColumns.kt): equal-width columns chosen from the width the grid is given. Its cells are `columns` (2) equal columns at
// most, each at least `minCellWidth` (320) wide, `spacing` (16) apart; one column is the full width. `.fixedColumns(n)` is
// exactly `n` equal columns whatever the width and however many cells (a short row leaves its last tracks empty).
//
// - `.flow(.rows)` (the default): the cells fill rows left to right, each row as tall as its tallest cell; with
//   `.stretchItems()` and more than one column, each cell is drawn at its row's height;
// - `.flow(.columns)`: one stack per column, each taking every `columns`-th cell, top-aligned.
//
// Inside this file SwiftUI's own grid is `SwiftUI.Grid`; the bare name is Bloom's.
#if canImport(SwiftUI)
import SwiftUI

/// How many columns a grid of `count` cells takes in `width` (ResponsiveGrid's `columns`, GridColumns.kt): as many cells at
/// least `minCellWidth` wide, `spacing` apart, as fit, at most `maxColumns` and the cell count, at least one. A minimum that is
/// not a positive number is the default (320), a maximum under one is one, and a negative spacing is none. A positive
/// `fixedColumns` is the count whatever the width and the cells.
func bloomGridColumns(width: Double, count: Int, maxColumns: Int, minCellWidth: Double, spacing: Double, fixedColumns: Int = 0) -> Int {
  if fixedColumns > 0 { return fixedColumns }
  let minimum = minCellWidth.isFinite && minCellWidth > 0 ? minCellWidth : 320
  let maximum = max(1, maxColumns)
  let gap = spacing.isFinite ? max(0, spacing) : 16
  let w = width.isFinite ? max(0, width) : 0
  return max(1, min(min(maximum, count), Int(((w + gap) / (minimum + gap)).rounded(.down))))
}

/// A cell's width in `width` split into `columns` equal tracks `spacing` apart (the full width for one column).
func bloomGridCellWidth(width: Double, columns: Int, spacing: Double) -> Double {
  guard columns > 1 else { return max(0, width) }
  return max(0, (width - spacing * Double(columns - 1)) / Double(columns))
}

/// `.minCellWidth("320")`: a width written as a string of points; anything else is the default (320).
func bloomGridPoints(_ text: String) -> Double {
  let trimmed = text.trimmingCharacters(in: .whitespaces)
  let digits = trimmed.hasSuffix("px") ? String(trimmed.dropLast(2)) : trimmed
  return Double(digits) ?? 320
}

public struct Grid<Content: View>: View {
  var maxColumns = 2
  var fixed = 0
  var minCell = 320.0
  var gap = 16.0
  var direction: Tokens.GridFlow = .rows
  var stretch = false
  let content: Content

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    _VariadicView.Tree(BloomGridCells(
      layout: BloomGridLayout(maxColumns: maxColumns, fixedColumns: fixed, minCellWidth: minCell, spacing: gap, flow: direction, stretchItems: stretch)
    )) { content }
  }

  /// `.columns(3)`: at most three columns.
  public func columns(_ count: Int) -> Self { var g = self; g.maxColumns = count; return g }
  /// `.fixedColumns(3)`: exactly three columns.
  public func fixedColumns(_ count: Int) -> Self { var g = self; g.fixed = count; return g }
  /// `.minCellWidth(140)`: a cell's narrowest width, in points.
  public func minCellWidth(_ points: Double) -> Self { var g = self; g.minCell = points; return g }
  /// `.minCellWidth("320")`: the same, written as a string.
  public func minCellWidth(_ points: String) -> Self { minCellWidth(bloomGridPoints(points)) }
  /// `.spacing(.xs)`: the gap across and down.
  public func spacing(_ space: Tokens.Space) -> Self { var g = self; g.gap = space.value; return g }
  public func spacing(_ points: Double) -> Self { var g = self; g.gap = points; return g }
  /// `.flow(.columns)`: one stack per column.
  public func flow(_ flow: Tokens.GridFlow) -> Self { var g = self; g.direction = flow; return g }
  /// `.stretchItems()`: each cell drawn at its row's height.
  public func stretchItems(_ value: Bool = true) -> Self { var g = self; g.stretch = value; return g }
}

extension Grid where Content == AnyView {
  /// `Grid(a, b, c)`: the cells written as arguments.
  public init<each Cell: View>(_ cells: repeat each Cell) {
    var views: [AnyView] = []
    repeat views.append(AnyView(each cells))
    let list = views
    self.content = AnyView(ForEach(list.indices, id: \.self) { list[$0] })
  }
}

/// Each cell as wide as its track (Compose measures a cell at exactly the track's width; a SwiftUI view would hug its content),
/// and as tall as its row when the grid stretches its items.
private struct BloomGridCells: _VariadicView_MultiViewRoot {
  let layout: BloomGridLayout

  func body(children: _VariadicView.Children) -> some View {
    layout {
      ForEach(children) { cell in
        cell.frame(maxWidth: .infinity, maxHeight: layout.stretchItems ? .infinity : nil, alignment: .topLeading)
      }
    }
  }
}

/// The grid's tracks (ResponsiveGrid.kt's `Layout`).
struct BloomGridLayout: Layout {
  let maxColumns: Int
  let fixedColumns: Int
  let minCellWidth: Double
  let spacing: Double
  let flow: Tokens.GridFlow
  let stretchItems: Bool

  struct Plan {
    var width: CGFloat = 0
    var columns = 1
    var cell: CGFloat = 0
    var gap: CGFloat = 0
    var origins: [CGPoint] = []
    var heights: [CGFloat] = []
    var size: CGSize = .zero
  }

  private func plan(_ proposal: ProposedViewSize, _ subviews: Subviews) -> Plan {
    var p = Plan()
    let count = subviews.count
    p.gap = CGFloat(max(0, spacing))
    // A grid given no width (a horizontal scroll's content) is as wide as its widest cell.
    if let w = proposal.width, w.isFinite {
      p.width = w
    } else {
      p.width = subviews.map { $0.sizeThatFits(.unspecified).width }.max() ?? 0
    }
    p.columns = bloomGridColumns(
      width: Double(p.width), count: count, maxColumns: maxColumns, minCellWidth: minCellWidth, spacing: Double(p.gap), fixedColumns: fixedColumns)
    p.cell = CGFloat(bloomGridCellWidth(width: Double(p.width), columns: p.columns, spacing: Double(p.gap)))
    let cols = p.columns
    let measured = subviews.map { $0.sizeThatFits(ProposedViewSize(width: p.cell, height: nil)).height }
    p.origins = Array(repeating: .zero, count: count)
    p.heights = measured
    if flow == .columns {
      var tops = Array(repeating: CGFloat(0), count: cols)
      for i in 0..<count {
        let c = i % cols
        if i >= cols { tops[c] += p.gap }
        p.origins[i] = CGPoint(x: CGFloat(c) * (p.cell + p.gap), y: tops[c])
        tops[c] += measured[i]
      }
      p.size = CGSize(width: p.width, height: tops.max() ?? 0)
    } else {
      let rows = count == 0 ? 0 : (count + cols - 1) / cols
      var y: CGFloat = 0
      for r in 0..<rows {
        let range = (r * cols)..<min(count, (r + 1) * cols)
        let rowHeight = range.map { measured[$0] }.max() ?? 0
        for i in range {
          p.origins[i] = CGPoint(x: CGFloat(i % cols) * (p.cell + p.gap), y: y)
          if stretchItems && cols > 1 { p.heights[i] = rowHeight }
        }
        y += rowHeight + (r < rows - 1 ? p.gap : 0)
      }
      p.size = CGSize(width: p.width, height: y)
    }
    return p
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    plan(proposal, subviews).size
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let p = plan(ProposedViewSize(width: bounds.width, height: bounds.height), subviews)
    for (i, subview) in subviews.enumerated() {
      let origin = p.origins[i]
      subview.place(
        at: CGPoint(x: bounds.minX + origin.x, y: bounds.minY + origin.y),
        anchor: .topLeading,
        proposal: ProposedViewSize(width: p.cell, height: p.heights[i]))
    }
  }
}
#endif
