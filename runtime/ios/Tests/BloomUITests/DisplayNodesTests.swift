// Charts.swift, Gradients.swift, Controls2.swift and SuggestionList.swift: their pure logic, and the call shapes the Swift backend
// emits. This file imports no SwiftUI on purpose, as an app's generated file names only a few of its declarations: `LinearGradient`,
// `Gradient`, `Slider` and `RawText` here must be BloomUI's.
#if canImport(SwiftUI)
import XCTest
import Bloom
import struct SwiftUI.Binding
@testable import BloomUI

private struct AppRow {
  let id: String
  let label: String
  var handle: String?
  var description: String?
  var avatar: String?
  let value: String
}

@MainActor
final class DisplayNodesTests: XCTestCase {
  // ---- gradients ----

  func testGradientStopsAreEvenAndOrdered() {
    XCTAssertEqual(BloomGradientStops.even(3), [0, 0.5, 1])
    XCTAssertEqual(BloomGradientStops.even(1), [0])
    XCTAssertEqual(BloomGradientStops.even(0), [])
    XCTAssertEqual(BloomGradientStops.ordered([0.4, 0.2, 1.5, -1]), [0.4, 0.4, 1, 1])
  }

  func testGradientCallShapesResolveToBloomUI() {
    let background: BloomColor? = nil
    let stops = LinearGradient(
      stops: [Gradient.Stop(color: .clear, location: 0), Gradient.Stop(color: .black.opacity(0.3), location: 0.4), Gradient.Stop(color: .black, location: 1)],
      startPoint: .top, endPoint: .bottom)
    XCTAssertEqual(stops.resolvedStops(in: .unresolved).map(\.location), [0, 0.4, 1])
    let colors = LinearGradient(colors: [background ?? .vivid, .black, .white], startPoint: .bottomLeading, endPoint: .topTrailing)
    XCTAssertEqual(colors.resolvedStops(in: .unresolved).map(\.location), [0, 0.5, 1])
  }

  func testEdgeScrimRampIsSmoothstepFromItsEdge() {
    let top = EdgeScrim.ramp(bottom: false)
    XCTAssertEqual(top.count, 17)
    XCTAssertEqual(top.first?.alpha, 1)
    XCTAssertEqual(top.first?.location, 0)
    XCTAssertEqual(top.last?.alpha, 0)
    XCTAssertEqual(top[8].alpha, 0.5, accuracy: 1e-9)
    let bottom = EdgeScrim.ramp(bottom: true)
    XCTAssertEqual(bottom.first?.location, 0)
    XCTAssertEqual(bottom.first?.alpha, 0)
    XCTAssertEqual(bottom.last?.location, 1)
    XCTAssertEqual(bottom.last?.alpha, 1)
  }

  // ---- charts ----

  func testSparklinePoints() {
    XCTAssertTrue(SparklineGeometry.points([1], width: 72, height: 28, inset: 2.5).isEmpty)
    let flat = SparklineGeometry.points([3, 3, 3], width: 72, height: 28, inset: 2.5)
    XCTAssertEqual(flat.map(\.y), [14, 14, 14])
    XCTAssertEqual(flat.map(\.x), [2.5, 36, 69.5])
    let rising = SparklineGeometry.points([0, 10], width: 72, height: 28, inset: 2.5)
    XCTAssertEqual(rising.map(\.y), [25.5, 2.5])
    XCTAssertEqual(SparklineGeometry.tangents(SparklineGeometry.points([0, 5, 3, 8], width: 72, height: 28, inset: 2.5)).count, 4)
  }

  func testSparklineCallShapes() {
    let series = [1.0, 4.0, 2.0]
    let sized = Sparkline(series, .with { o1 in o1.width = 240; o1.height = 48 }).shape(.sharp).tint(.accent)
    XCTAssertEqual(sized.options.width, 240)
    XCTAssertFalse(sized.curved)
    XCTAssertFalse(Sparkline(series).filled(false).isFilled)
    XCTAssertEqual(SparklineGeometry.role(.negative), BloomColor(.errorText))
  }

  func testMeterFractionAndSpacePoints() {
    XCTAssertEqual(bloomMeterFraction(5, 10), 0.5)
    XCTAssertEqual(bloomMeterFraction(15, 10), 1)
    XCTAssertEqual(bloomMeterFraction(1, 0), 0)
    XCTAssertEqual(bloomMeterFraction(.nan, 10), 0)
    XCTAssertEqual(bloomSpacePoints("14"), 14)
    XCTAssertEqual(bloomSpacePoints("2xs"), 2)
    XCTAssertEqual(bloomSpacePoints("nope"), 0)
  }

  func testMeterRingModifiers() {
    // A number written as text is points (`.thickness("14")`), a token its rung.
    XCTAssertEqual(MeterRing(3, 4).thickness("14").stroke, 14)
    XCTAssertEqual(MeterRing(3, 4).thickness(.xxs).stroke, 2)
    XCTAssertEqual(MeterRing(3, 4).size(.xl).side, 20)
    XCTAssertEqual(MeterRing(3, 4).size(96.0).side, 96)
    XCTAssertEqual(MeterRing.reading(0.426, nil), "43%")
    XCTAssertEqual(MeterRing.reading(0.5, "5 of 10"), "5 of 10")
    XCTAssertEqual(StatBar("Storage", 30, 100).rangeLabels("0", "100").maxLabel, "100")
  }

  // ---- slider ----

  func testSliderQuantize() {
    XCTAssertEqual(SliderMetrics.quantize(0.30000001, min: 0, max: 1, step: 0.1), 0.3)
    XCTAssertEqual(SliderMetrics.quantize(47, min: 0, max: 100, step: 5), 45)
    XCTAssertEqual(SliderMetrics.quantize(140, min: 0, max: 100, step: 1), 100)
    XCTAssertEqual(SliderMetrics.quantize(3.3, min: 0, max: 10, step: 0), 3.3)
    XCTAssertEqual(SliderMetrics.decimals(0.25), 2)
    XCTAssertEqual(SliderMetrics.decimals(1), 0)
    XCTAssertEqual(SliderMetrics.decimals(0.00001), 5)
    XCTAssertEqual(SliderMetrics.plain(5), "5")
    XCTAssertEqual(SliderMetrics.plain(2.5), "2.5")
  }

  func testSliderCallShape() {
    var stored = 10.0
    let slider = Slider(Binding(get: { stored }, set: { stored = $0 }), "Starts at")
      .bounds(0.0, 30.0)
      .step(1.0)
      .valueFormat { v in "\(Int(v))s" }
      .onCommit { v in stored = v }
    XCTAssertEqual(slider.upper, 30)
    XCTAssertEqual(slider.format?(4), "4s")
  }

  // ---- time field ----

  func testTimeParsing() {
    let cases: [(String, String?)] = [
      ("9", "09:00"), ("930", "09:30"), ("9.30", "09:30"), ("9:3", "09:30"), ("0930", "09:30"), ("9 30", "09:30"),
      ("9pm", "21:00"), ("9:30 p.m.", "21:30"), ("12am", "00:00"), ("12 PM", "12:00"), ("21:30", "21:30"),
      ("25", nil), ("9:60", nil), ("13pm", nil), ("", nil), ("abc", nil), ("9::30", nil),
    ]
    for (typed, expected) in cases {
      XCTAssertEqual(TimeFieldClock.parse(typed), expected, typed)
    }
  }

  func testTimeFormattingSnappingAndStepping() {
    XCTAssertEqual(TimeFieldClock.minutes("14:30"), 870)
    XCTAssertNil(TimeFieldClock.minutes("24:00"))
    XCTAssertEqual(TimeFieldClock.text(-30), "23:30")
    XCTAssertEqual(TimeFieldClock.format("14:30", "12h"), "2:30 PM")
    XCTAssertEqual(TimeFieldClock.format("00:05", "12h"), "12:05 AM")
    XCTAssertEqual(TimeFieldClock.format("9:05", "24h"), "09:05")
    XCTAssertEqual(TimeFieldClock.snap("09:07", step: 5, min: nil, max: nil), "09:05")
    XCTAssertEqual(TimeFieldClock.snap("07:00", step: 5, min: "08:00", max: nil), "08:00")
    XCTAssertNil(TimeFieldClock.snap("07:00", step: 5, min: "10:00", max: "09:00"))
    XCTAssertEqual(TimeFieldClock.step(nil, direction: 1, step: 15, min: "08:00", max: nil), "08:00")
    XCTAssertEqual(TimeFieldClock.step("23:55", direction: 1, step: 15, min: nil, max: nil), "23:59")
    XCTAssertEqual(TimeFieldClock.step("10:00", direction: -1, step: 5, min: nil, max: nil), "09:55")
  }

  // ---- marks and text ----

  func testRadioDiameterAndViewBox() {
    XCTAssertEqual(RadioIndicator.diameter(.sm), 14)
    XCTAssertEqual(RadioIndicator.diameter(.md), 16)
    XCTAssertEqual(RadioIndicator.diameter(.lg), 20)
    let box = bloomViewBox("0 0 67.65 74.16")
    XCTAssertEqual(box.width, 67.65)
    XCTAssertEqual(box.height, 74.16)
    XCTAssertEqual(bloomViewBox("0,0,0,10").width, 24)
  }

  func testRawTextAndInlineMarkdownAreTextRuns() {
    let joined = RawText("Joined", " ", "May 2024")
    XCTAssertEqual(joined.textRuns.map(\.content).joined(), "Joined May 2024")
    let runs = InlineMarkdown("a **b** [c](https://example.com)").textRuns
    XCTAssertEqual(runs.map(\.content).joined(), "a b c")
    XCTAssertTrue(runs.contains { $0.content == "b" && $0.ink.weight == .semibold })
    XCTAssertTrue(runs.contains { $0.content == "c" && $0.ink.foreground == BloomColor(.primaryText) })
  }

  // ---- suggestion list ----

  func testSuggestionRowsAreReadByFieldName() {
    let app = SuggestionRowFields(reading: AppRow(id: "u1", label: "Ada", handle: "@ada", description: nil, avatar: "", value: "ada"))
    XCTAssertEqual(app, SuggestionRowFields(id: "u1", label: "Ada", handle: "@ada"))
    let own = SuggestionRowFields(reading: ComposerSuggestion(id: "c", label: "/help", group: "Commands", disabled: true))
    XCTAssertEqual(own.group, "Commands")
    XCTAssertTrue(own.disabled)
  }

  func testSuggestionListStatusAndActiveRow() {
    typealias List = SuggestionList<AppRow>
    XCTAssertEqual(List.status(rows: 0, loading: true, showEmpty: true, loadingLabel: nil, emptyLabel: nil), "Searching…")
    XCTAssertEqual(List.status(rows: 0, loading: false, showEmpty: true, loadingLabel: nil, emptyLabel: "Nada"), "Nada")
    XCTAssertNil(List.status(rows: 0, loading: false, showEmpty: false, loadingLabel: nil, emptyLabel: nil))
    XCTAssertNil(List.status(rows: 2, loading: true, showEmpty: true, loadingLabel: nil, emptyLabel: nil))
    XCTAssertEqual(List.active(5, count: 3), 2)
    XCTAssertEqual(List.active(nil, count: 3), -1)
    XCTAssertEqual(List.active(-4, count: 3), -1)
  }

  func testSuggestionListCallShape() {
    let mention = true
    let shown = [AppRow(id: "u1", label: "Ada", value: "ada")]
    var picked: String? = nil
    var active = 0
    let list = SuggestionList(mention ? "mention" : "command", shown, .with { o1 in
      o1.onSelectSuggestion = { row, _ in picked = row.value }
      o1.onActiveIndexChange = { i in active = i }
      o1.activeIndex = active
      o1.loading = mention
      o1.showEmpty = mention
      o1.maxHeight = 232
      o1.label = "People"
    })
    .activeIndex(active)
    XCTAssertEqual(list.kind, .mention)
    list.options.onSelectSuggestion?(shown[0], 0)
    list.options.onActiveIndexChange?(3)
    XCTAssertEqual(picked, "ada")
    XCTAssertEqual(active, 3)
  }
}
#endif
