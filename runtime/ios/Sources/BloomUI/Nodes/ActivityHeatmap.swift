// `ActivityHeatmap(days)` on iOS, as the DOM's `activity-heatmap.ts` and Compose's `ActivityHeatmap.kt` draw it: a contribution
// graph of weeks.
//
// - **A grid of weeks.** Columns of weeks by seven weekday rows of rounded squares (a quarter of the cell, 2 at least), each coloured
//   by its day's count: a positive count takes `colorScale[number of levels it meets]` (clamped), a day with none `emptyTint`. The
//   defaults are the thresholds 3, 6 and 10 over four opacity steps of the primary colour (0.32, 0.52, 0.75, 1) on the muted fill.
//   The first column starts on the week's first day (`weekStart`: 0 Sunday, 1 Monday); the days after `endDate` are blank cells.
// - **UTC, and never the clock.** The grid (Bloom's `heatmapGrid`) ends on `endDate` (`YYYY-MM-DD`), else on the latest day of the
//   data: the graph never reads the system clock, so a page that wants today passes it.
// - **Its natural size.** The graph is exactly the grid's width (plus the weekday column when there is one), at the start of its
//   parent: it neither stretches nor shrinks. A month's short name (10, the faint ink) labels the first column of that month, in the
//   locale, in a 16 row over the grid (`labels` gives words of your own, with weekday names for a 26 column of them to the left).
// - **Pressing.** With `onPressDay` each populated cell is a button named "date: count", given the day as an `ActivityHeatmapDay`.

#if canImport(SwiftUI)
import Bloom
import Foundation
import SwiftUI

/// The default thresholds: 1-2, 3-5, 6-9, 10+.
let activityHeatmapLevels: [Double] = [3, 6, 10]
/// Four steps for three thresholds: a level is the number of thresholds a count meets, so `N` thresholds address `N + 1` colours.
let activityHeatmapAlphas: [Double] = [0.32, 0.52, 0.75, 1]

/// A cell's corner: a quarter of its side, rounded, 2 at least.
func activityHeatmapRadius(_ cell: Double) -> Double { max(2, (cell * 0.25).rounded()) }

/// The grid's width: its columns and the gaps between them.
func activityHeatmapWidth(columns: Int, cell: Double, gap: Double) -> Double {
  Double(columns) * cell + gap * Double(max(0, columns - 1))
}

/// A month's first column and the month (0-11): where the month row names it.
struct ActivityHeatmapMonthStart: Hashable {
  let column: Int
  let month: Int
}

/// Each month's first column, oldest first.
func activityHeatmapMonthStarts(_ months: [Int]) -> [ActivityHeatmapMonthStart] {
  var starts: [ActivityHeatmapMonthStart] = []
  var last = -1
  for (column, month) in months.enumerated() where month != last {
    last = month
    starts.append(ActivityHeatmapMonthStart(column: column, month: month))
  }
  return starts
}

public struct ActivityHeatmap: View {
  let data: [ActivityHeatmapDay]
  var dayCount = 364
  var end: String?
  var thresholds: [Double]?
  var empty: BloomColor?
  var scale: [BloomColor]?
  var cell: Double = 12
  var gap: Double = 3
  var first = 0
  var monthWords: [String]?
  var weekdayWords: [String]?
  var pressed: ((ActivityHeatmapDay) -> Void)?
  @Environment(\.bloomPalette) private var palette
  @Environment(\.locale) private var locale

  public init(_ data: [ActivityHeatmapDay]?) { self.data = data ?? [] }

  public func days(_ count: Int) -> Self { var c = self; c.dayCount = count; return c }
  public func days(_ count: Double) -> Self { days(Int(count)) }
  public func endDate(_ date: String?) -> Self { var c = self; c.end = date; return c }
  public func levels(_ levels: [Double]) -> Self { var c = self; c.thresholds = levels; return c }
  public func levels(_ levels: [Int]) -> Self { self.levels(levels.map(Double.init)) }
  public func emptyTint(_ color: BloomColor) -> Self { var c = self; c.empty = color; return c }
  @_disfavoredOverload public func emptyTint(_ role: Tokens.ColorRole) -> Self { emptyTint(BloomColor(stringLiteral: role.rawValue)) }
  public func colorScale(_ colors: [BloomColor]) -> Self { var c = self; c.scale = colors.isEmpty ? nil : colors; return c }
  public func cellSize(_ points: Double) -> Self { var c = self; c.cell = points; return c }
  public func cellSize(_ space: Tokens.Space) -> Self { cellSize(space.value) }
  public func spacing(_ points: Double) -> Self { var c = self; c.gap = points; return c }
  public func spacing(_ space: Tokens.Space) -> Self { spacing(space.value) }
  public func weekStart(_ day: Int) -> Self { var c = self; c.first = day == 1 ? 1 : 0; return c }
  /// Words of the app's own for the axes: twelve short month names (January first), seven weekday names (Sunday first).
  public func labels(months: [String]? = nil, weekdays: [String]? = nil) -> Self {
    var c = self
    c.monthWords = months
    c.weekdayWords = weekdays
    return c
  }
  public func onPressDay(_ action: @escaping (ActivityHeatmapDay) -> Void) -> Self { var c = self; c.pressed = action; return c }

  private var colours: [SwiftUI.Color] {
    if let scale { return scale.map { palette.color($0) } }
    let primary = palette.resolved(BloomColor(.primary))
    return activityHeatmapAlphas.map { alpha in
      var step = primary
      step.alpha *= alpha
      return step.color
    }
  }

  public var body: some View {
    let colours = colours
    if let grid = heatmapGrid(
      data, days: dayCount, endDate: end, levels: thresholds ?? activityHeatmapLevels, weekStart: first, steps: colours.count)
    {
      drawn(grid, colours)
    } else {
      // No day to end on: nothing drawn, as the DOM's empty element.
      EmptyView()
    }
  }

  private func drawn(_ grid: HeatmapGrid, _ colours: [SwiftUI.Color]) -> some View {
    let none = palette.color(empty ?? BloomColor(.mutedFill))
    let faint = palette.color(BloomColor(.textTertiary))
    let names = monthWords ?? {
      let formatter = DateFormatter()
      formatter.locale = locale
      return formatter.shortMonthSymbols ?? []
    }()
    let gutter = weekdayWords == nil ? 0 : 26 + gap
    let width = activityHeatmapWidth(columns: grid.columns.count, cell: cell, gap: gap)
    let shape = RoundedRectangle(cornerRadius: activityHeatmapRadius(cell), style: .continuous)
    return VStack(alignment: .leading, spacing: 0) {
      // The month row: each month's name over the first column of it, from that column's leading edge (it may run past the grid).
      ZStack(alignment: .topLeading) {
        ForEach(activityHeatmapMonthStarts(grid.months), id: \.column) { start in
          SwiftUI.Text(start.month < names.count ? names[start.month] : "")
            .font(.system(size: 10)).foregroundStyle(faint).lineLimit(1).fixedSize()
            .padding(.leading, Double(start.column) * (cell + gap))
        }
      }
      .frame(width: width, height: 16, alignment: .topLeading)
      .padding(.leading, gutter)
      HStack(alignment: .top, spacing: gap) {
        if let weekdays = weekdayWords {
          VStack(alignment: .leading, spacing: gap) {
            ForEach(0..<7, id: \.self) { row in
              let index = (first + row) % 7
              SwiftUI.Text(index < weekdays.count ? weekdays[index] : "")
                .font(.system(size: 10)).foregroundStyle(faint).lineLimit(1)
                .frame(width: 26, height: cell, alignment: .leading)
            }
          }
        }
        ForEach(Array(grid.columns.enumerated()), id: \.offset) { _, column in
          VStack(spacing: gap) {
            ForEach(Array(column.enumerated()), id: \.offset) { _, day in
              square(day, colours, none, shape)
            }
          }
        }
      }
    }
    .fixedSize()
  }

  @ViewBuilder
  private func square(_ day: HeatmapCell, _ colours: [SwiftUI.Color], _ none: SwiftUI.Color, _ shape: RoundedRectangle) -> some View {
    let fill: SwiftUI.Color =
      day.blank ? .clear : day.count <= 0 ? none : day.level < colours.count ? colours[day.level] : none
    let box = shape.fill(fill).frame(width: cell, height: cell)
    if !day.blank, let pressed {
      Button { pressed(ActivityHeatmapDay(date: day.date, count: day.count)) } label: { box }
        .buttonStyle(.plain)
        .accessibilityLabel("\(day.date): \(day.count)")
    } else {
      box
    }
  }
}
#endif
