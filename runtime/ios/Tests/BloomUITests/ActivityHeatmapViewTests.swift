// ActivityHeatmap's drawing on iOS (`Sources/BloomUI/Nodes/ActivityHeatmap.swift`): the cell's corner, the grid's width and where the
// month row names each month, as Compose's `ActivityHeatmap.kt` and the DOM's `activity-heatmap.ts` draw them.
import Bloom
import Testing

@testable import BloomUI

@Suite struct ActivityHeatmapViewTests {
  @Test func aCellsCornerIsAQuarterOfItTwoAtLeast() {
    #expect(activityHeatmapRadius(12) == 3)
    #expect(activityHeatmapRadius(11) == 3)
    #expect(activityHeatmapRadius(6) == 2)
  }

  @Test func theGridIsItsColumnsAndTheGapsBetweenThem() {
    #expect(activityHeatmapWidth(columns: 18, cell: 11, gap: 3) == 18 * 11 + 17 * 3)
    #expect(activityHeatmapWidth(columns: 0, cell: 12, gap: 3) == 0)
  }

  @Test func eachMonthIsNamedOverItsFirstColumn() throws {
    let grid = try #require(heatmapGrid([], days: 60, endDate: "2026-12-06", levels: [3, 6, 10], weekStart: 0, steps: 4))
    let starts = activityHeatmapMonthStarts(grid.months)
    #expect(starts.map(\.month) == [9, 10, 11])
    #expect(starts.first?.column == 0)
  }

  @Test @MainActor func theDefaultsAreFourStepsForThreeThresholds() {
    #expect(activityHeatmapLevels.count + 1 == activityHeatmapAlphas.count)
    var pressed: [ActivityHeatmapDay] = []
    _ = ActivityHeatmap([ActivityHeatmapDay(date: "2026-12-06", count: 2)])
      .days(119).endDate("2026-12-06").levels([2, 5]).emptyTint(.mutedFill).cellSize("11").spacing(3.0).weekStart(1)
      .labels(months: ["Ene"], weekdays: ["D"]).onPressDay { pressed.append($0) }
    #expect(pressed.isEmpty)
    // A colour role value (a function's `ColorRole`) as the empty days' tint, as a token is.
    let role: Tokens.ColorRole = .mutedFill
    _ = ActivityHeatmap([]).emptyTint(role)
  }
}
