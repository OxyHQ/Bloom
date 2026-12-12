// The plots' motion on SwiftUI (`PlotMotion.swift`): held to the web's values (`runtime/plot-parity.generated.json`, generated from
// `plot-motion.ts`), and the clock that draws a plot in and morphs it, its first frame and Reduce Motion.
#if canImport(SwiftUI)
import XCTest
@testable import BloomUI

final class PlotMotionTests: XCTestCase {
  /// The parity file, read from the source tree.
  private func parity() throws -> [String: Any] {
    let url = URL(fileURLWithPath: #filePath)
      .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
      .appendingPathComponent("plot-parity.generated.json")
    let data = try Data(contentsOf: url)
    return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
  }

  private func doubles(_ v: Any?) -> [Double] { (v as? [NSNumber] ?? []).map(\.doubleValue) }

  func testTheLineBetweenItsPointsMatchesTheWeb() throws {
    let cases = try XCTUnwrap(parity()["seriesAt"] as? [[String: Any]])
    XCTAssertFalse(cases.isEmpty)
    for c in cases {
      let s = plotSeries(doubles(c["values"]))
      let curved = try XCTUnwrap(c["curved"] as? Bool)
      for (x, y) in zip(doubles(c["xs"]), doubles(c["ys"])) {
        XCTAssertEqual(seriesAt(s, x, curved: curved), y, accuracy: 1e-8, "\(c["values"]!) at \(x)")
      }
    }
  }

  func testTheMorphMatchesTheWeb() throws {
    let cases = try XCTUnwrap(parity()["morph"] as? [[String: Any]])
    for c in cases {
      let m = morphSeries(
        plotSeries(doubles(c["from"])), plotSeries(doubles(c["to"])), try XCTUnwrap(c["t"] as? Double),
        curved: try XCTUnwrap(c["curved"] as? Bool))
      let xs = doubles(c["xs"])
      let ys = doubles(c["ys"])
      XCTAssertEqual(m.xs.count, xs.count)
      for i in xs.indices {
        XCTAssertEqual(m.xs[i], xs[i], accuracy: 1e-8)
        XCTAssertEqual(m.ys[i], ys[i], accuracy: 1e-8)
      }
    }
  }

  func testTheScrubMatchesTheWeb() throws {
    let p = try parity()
    for c in try XCTUnwrap(p["nearest"] as? [[String: Any]]) {
      let n = c.mapValues { ($0 as? NSNumber)?.doubleValue ?? 0 }
      XCTAssertEqual(
        chartNearestIndex(n["x"]!, count: Int(n["count"]!), left: n["left"]!, right: n["right"]!), Int(n["index"]!), "\(c)")
    }
    for c in try XCTUnwrap(p["keys"] as? [[String: Any]]) {
      let step = plotKeyStep(c["key"] as! String, current: (c["current"] as? NSNumber)?.intValue, count: (c["count"] as! NSNumber).intValue)
      // A category, `null` (Escape: clear) or "none" (the key does not move it).
      let expected: PlotKeyStep? = switch c["next"] {
      case let n as NSNumber: .move(n.intValue)
      case is NSNull: .clear
      default: nil
      }
      XCTAssertEqual(step, expected, "\(c)")
    }
    for c in try XCTUnwrap(p["labels"] as? [[String: Any]]) {
      let n = c.mapValues { ($0 as? NSNumber)?.doubleValue ?? 0 }
      XCTAssertEqual(chartLabelOffset(n["x"]!, labelWidth: n["labelWidth"]!, width: n["width"]!), n["offset"]!)
    }
    // The motion tokens' curves, solved as the browser solves them.
    let easing = try XCTUnwrap(p["easing"] as? [String: Any])
    let ts = doubles(easing["ts"])
    for (t, y) in zip(ts, doubles(easing["restack"])) { XCTAssertEqual(PlotTiming.drawIn.ease(t), y, accuracy: 1e-8) }
    for (t, y) in zip(ts, doubles(easing["roll"])) { XCTAssertEqual(PlotTiming.morph.ease(t), y, accuracy: 1e-8) }
    XCTAssertEqual(PlotTiming.drawIn.duration, 600)
    XCTAssertEqual(PlotTiming.morph.duration, 400)
  }

  func testTheFirstDataDrawsInFromNothing() {
    let motion = PlotMotion()
    motion.set([plotSeries([0, 1])], curved: true, now: 1000, reduced: false)
    // The first frame shows none of the line.
    XCTAssertEqual(motion.state(at: 1000).reveal, 0)
    XCTAssertEqual(motion.state(at: 1000).shown, [plotSeries([0, 1])])
    let mid = motion.state(at: 1300).reveal
    XCTAssertGreaterThan(mid, 0)
    XCTAssertLessThan(mid, 1)
    XCTAssertEqual(motion.state(at: 1600).reveal, 1)
    XCTAssertTrue(motion.playing(at: 1599))
    XCTAssertFalse(motion.playing(at: 1600))
  }

  func testNewDataMorphsFromWhereTheLineIsAndHandsOver() {
    let motion = PlotMotion()
    motion.set([plotSeries([0, 0])], curved: false, now: 0, reduced: false)
    motion.set([plotSeries([1, 1])], curved: false, now: 1000, reduced: false)
    XCTAssertEqual(motion.state(at: 1000).shown, [plotSeries([0, 0])])
    let mid = motion.state(at: 1100).shown[0].ys[0]
    XCTAssertGreaterThan(mid, 0)
    XCTAssertLessThan(mid, 1)
    // A live update meanwhile carries on from there: no jump.
    motion.set([plotSeries([0.5, 0.5])], curved: false, now: 1100, reduced: false)
    XCTAssertEqual(motion.state(at: 1100).shown[0].ys[0], mid, accuracy: 1e-9)
    XCTAssertEqual(motion.state(at: 2000).shown, [plotSeries([0.5, 0.5])])
    // The same data again plays nothing.
    motion.set([plotSeries([0.5, 0.5])], curved: false, now: 3000, reduced: false)
    XCTAssertFalse(motion.playing(at: 3000))
  }

  func testReduceMotionDrawsAtOnce() {
    let motion = PlotMotion()
    motion.set([plotSeries([0, 1])], curved: true, now: 0, reduced: true)
    XCTAssertEqual(motion.state(at: 0).reveal, 1)
    motion.set([plotSeries([1, 0])], curved: true, now: 10, reduced: true)
    XCTAssertEqual(motion.state(at: 10).shown, [plotSeries([1, 0])])
    XCTAssertNil(motion.endsAt)
  }

  @MainActor func testChartPlotModifiersAndColours() {
    let plot = ChartPlot([[0.5, 1]]).style(.line).shape(.sharp).gridLines([0, 1]).palette(6).tint(.negative)
      .referenceLine(0.5).bars([0.1, 0.2]).labels(["a", "b"])
    XCTAssertEqual(plot.style, .line)
    XCTAssertFalse(plot.curved)
    XCTAssertEqual(plot.first, 6)
    XCTAssertEqual(plot.reference, 0.5)
    XCTAssertEqual(plot.barValues, [0.1, 0.2])
    XCTAssertEqual(plot.words, ["a", "b"])
    XCTAssertEqual(ChartPlot.colour(0, emphasis: false, first: 6, tone: .negative), BloomColor(.errorText))
    XCTAssertEqual(ChartPlot.colour(1, emphasis: true, first: 6, tone: .negative), BloomColor(.chart7Active))
    XCTAssertEqual(ChartPlot.colour(4, emphasis: false, first: 6, tone: nil), BloomColor(.chart1))
    XCTAssertEqual(chartIdleRuns([3, 0, 0, 4, 5]).map { [$0.dashed ? 1 : 0, $0.from, $0.to] }, [[0, 0, 1], [1, 1, 2], [0, 2, 4]])
  }

  @MainActor func testTextContentTransition() {
    let text = Text("$0.4908").contentTransition(.numeric, 0.4908)
    XCTAssertEqual(text.transition, .numeric)
    XCTAssertEqual(text.transitionValue, 0.4908)
    XCTAssertEqual(Text("3").contentTransition(.roll, 3).transitionValue, 3)
  }
}
#endif
