// ActivityHeatmap's grid on iOS (`Sources/Bloom/ActivityHeatmap.swift`) held to the vectors the DOM's tests and Android's JVM
// program use (runtime/web/src/__tests__/activity-heatmap.test.ts, compiler/crates/native/tests/jvm/ActivityHeatmapConformance.kt).
import Testing

@testable import Bloom

private let defaults: [Double] = [3, 6, 10]

private func cell(_ grid: HeatmapGrid, _ date: String) -> HeatmapCell? {
  grid.columns.joined().first { $0.date == date }
}

@Suite struct ActivityHeatmapTests {
  @Test func weeksEndingOnASunday() throws {
    // 2026-12-06 is a Sunday: 119 days back starts on a Monday (2026-08-10), the grid on the Sunday before it: 18 columns.
    let card = try #require(heatmapGrid([], days: 119, endDate: "2026-12-06", levels: defaults, weekStart: 0, steps: 4))
    #expect(card.columns.count == 18)
    #expect(card.columns[0][0].date == "2026-08-09")
    #expect(card.columns.last?[0].date == "2026-12-06")
    #expect(card.columns.last?.dropFirst().allSatisfy(\.blank) == true)
  }

  @Test func aCountTakesTheStepsItMeets() throws {
    let days = [
      ActivityHeatmapDay(date: "2026-12-06", count: 1),
      ActivityHeatmapDay(date: "2026-12-05", count: 3),
      ActivityHeatmapDay(date: "2026-12-04", count: 6),
      ActivityHeatmapDay(date: "2026-12-03", count: 10),
      ActivityHeatmapDay(date: "2026-12-02", count: 0),
      // Two entries of one day add up; a time after the date is the same day.
      ActivityHeatmapDay(date: "2026-12-01T23:00:00Z", count: 2),
      ActivityHeatmapDay(date: "2026-12-01", count: 2),
    ]
    let steps = try #require(heatmapGrid(days, days: 364, endDate: "2026-12-06", levels: defaults, weekStart: 0, steps: 4))
    #expect(cell(steps, "2026-12-06")?.level == 0)
    #expect(cell(steps, "2026-12-05")?.level == 1)
    #expect(cell(steps, "2026-12-04")?.level == 2)
    #expect(cell(steps, "2026-12-03")?.level == 3)
    #expect(cell(steps, "2026-12-02")?.count == 0)
    #expect(cell(steps, "2026-12-01")?.count == 4)
    #expect(cell(steps, "2026-12-01")?.level == 1)
  }

  @Test func noEndIsTheLatestDayNeverTheClock() throws {
    let latest = try #require(
      heatmapGrid([ActivityHeatmapDay(date: "2020-02-29", count: 4)], days: 7, endDate: nil, levels: defaults, weekStart: 0, steps: 4))
    #expect(latest.columns.joined().last { !$0.blank }?.date == "2020-02-29")
    #expect(cell(latest, "2020-02-29")?.level == 1)
    #expect(heatmapGrid([], days: 7, endDate: nil, levels: defaults, weekStart: 0, steps: 4) == nil)
  }

  @Test func mondayFirstMovesTheFirstColumn() throws {
    let sunday = try #require(heatmapGrid([], days: 10, endDate: "2026-12-06", levels: defaults, weekStart: 0, steps: 4))
    let monday = try #require(heatmapGrid([], days: 10, endDate: "2026-12-06", levels: defaults, weekStart: 1, steps: 4))
    #expect(sunday.columns.count == 3)
    #expect(monday.columns.count == 2)
    #expect(sunday.columns.joined().filter { !$0.blank }.count == 15)
    #expect(monday.columns.joined().filter { !$0.blank }.count == 14)
  }

  @Test func eachColumnsMonth() throws {
    let months = try #require(heatmapGrid([], days: 60, endDate: "2026-12-06", levels: defaults, weekStart: 0, steps: 4))
    var distinct: [Int] = []
    for month in months.months where !distinct.contains(month) { distinct.append(month) }
    #expect(distinct == [9, 10, 11])
    #expect(months.months.last == 11)
  }

  @Test func thresholdsOfItsOwnAndAClampedLevel() throws {
    let own = try #require(
      heatmapGrid([ActivityHeatmapDay(date: "2026-12-06", count: 2)], days: 364, endDate: "2026-12-06", levels: [2], weekStart: 0, steps: 2))
    #expect(cell(own, "2026-12-06")?.level == 1)
    let clamped = try #require(
      heatmapGrid([ActivityHeatmapDay(date: "2026-12-06", count: 50)], days: 364, endDate: "2026-12-06", levels: defaults, weekStart: 0, steps: 2))
    #expect(cell(clamped, "2026-12-06")?.level == 1)
  }
}
