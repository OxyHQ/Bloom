// The top chrome stack (ADR 0020, Material/ChromeStack.swift): `bloomChromeStackState` held to every case the web and Android are held to
// (`runtime/conformance/chrome-stack.cases`), and the screen's registry: a member in a kept tab out of sight or folded by its `Collapsible` is
// never the live one, a member that leaves changes the state at once, and a pull's stretch moves the foot with the content.
#if canImport(SwiftUI)
import SwiftUI
import XCTest
@testable import BloomUI

@MainActor
final class ChromeStackTests: XCTestCase {
  func testVisibilityClipsToFloatingPanelBeforeComparingArea() {
    let window = CGRect(x: 0, y: 0, width: 390, height: 844)
    let viewport = CGRect(x: 8, y: 420, width: 374, height: 396)
    let cover = CGRect(x: 8, y: 270, width: 374, height: 200)
    XCTAssertTrue(bloomIsVisible(cover, in: window, viewport: nil, threshold: 1))
    XCTAssertTrue(bloomIsVisible(cover, in: window, viewport: viewport, threshold: 0.25))
    XCTAssertFalse(bloomIsVisible(cover, in: window, viewport: viewport, threshold: 0.26))
    XCTAssertFalse(bloomIsVisible(cover.offsetBy(dx: 0, dy: -50), in: window, viewport: viewport, threshold: 0))
  }

  private struct Case {
    let name: String
    let input: BloomStackInput
    let want: BloomStackState
  }

  /// `flow:height:shown:folded` apart with `,`; `-` for none (and a flow of `-`: not laid out).
  private static func members(_ field: String) throws -> [BloomStackMember] {
    guard field != "-" else { return [] }
    return try field.split(separator: ",").map { member in
      let parts = member.split(separator: ":").map(String.init)
      XCTAssertEqual(parts.count, 4, "member \(member)")
      let flow: Double? = parts[0] == "-" ? nil : Double(parts[0])
      if parts[0] != "-" { XCTAssertNotNil(flow, "flow \(member)") }
      return BloomStackMember(
        flow: flow,
        height: try XCTUnwrap(Double(parts[1])),
        shown: parts[2] == "1",
        folded: parts[3] == "1"
      )
    }
  }

  private static func cases() throws -> [Case] {
    // Tests/BloomUITests/ChromeStackTests.swift → runtime/
    let url = URL(fileURLWithPath: #filePath)
      .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
      .appendingPathComponent("conformance/chrome-stack.cases")
    let text = try String(contentsOf: url, encoding: .utf8)
    return try text.split(separator: "\n").compactMap { line -> Case? in
      let trimmed = line.trimmingCharacters(in: .whitespaces)
      guard !trimmed.isEmpty, !trimmed.hasPrefix("#") else { return nil }
      let fields = line.split(separator: "|", omittingEmptySubsequences: false).map { $0.trimmingCharacters(in: .whitespaces) }
      XCTAssertEqual(fields.count, 5, "case \(line)")
      let input = fields[1].split(separator: " ").map(String.init)
      let want = try fields[4].split(separator: " ").map { try XCTUnwrap(Double($0)) }
      XCTAssertEqual(input.count, 4, "input \(fields[1])")
      XCTAssertEqual(want.count, 8, "state \(fields[4])")
      return Case(
        name: fields[0],
        input: BloomStackInput(
          toolbar: try XCTUnwrap(BloomStackToolbar(rawValue: input[0])),
          edge: try XCTUnwrap(BloomStackEdge(rawValue: input[1])),
          foot: try XCTUnwrap(Double(input[2])),
          offset: try XCTUnwrap(Double(input[3])),
          members: try members(fields[2]),
          content: try members(fields[3])
        ),
        want: BloomStackState(
          live: Int(want[0]), stuck: want[1], fill: want[2], edge: want[3], memberFill: want[4], hairline: want[5], height: want[6],
          line: want[7])
      )
    }
  }

  func testEveryCaseOfTheThreePlatforms() throws {
    let all = try Self.cases()
    XCTAssertGreaterThan(all.count, 20)
    for c in all {
      XCTAssertEqual(bloomChromeStackState(c.input), c.want, c.name)
    }
  }

  func testTransparentAtRestWhateverIsUnderTheToolbar() throws {
    for c in try Self.cases() where c.input.offset == 0 && c.input.toolbar == .floating && c.input.edge == .auto {
      XCTAssertEqual([c.want.fill, c.want.edge, c.want.memberFill], [0, 0, 0], c.name)
    }
  }

  // The registry: a floating toolbar whose foot is 80 down the screen, and a strip 38 high.

  private func stack() -> BloomChromeStack {
    let stack = BloomChromeStack()
    stack.toolbar = .floating
    stack.edge = .auto
    stack.foot = 80
    return stack
  }

  /// A strip drawn at the foot with `under` of content gone up under it (its first row that much above its flow place).
  private func strip(in stack: BloomChromeStack, under: Double, inSight: Bool = true) -> BloomChromeMember {
    let member = BloomChromeMember()
    member.inSight = inSight
    stack.pin(member)
    member.drawn(CGRect(x: 0, y: 80, width: 390, height: 38))
    member.followed(at: 80 + 38 - under)
    return member
  }

  func testAStripAtRestLeavesTheToolbarTransparentAndScrolledUnderItFillsIt() {
    let stack = stack()
    let member = strip(in: stack, under: 0)
    XCTAssertEqual(stack.state.live, 0)
    XCTAssertEqual(stack.state.fill, 0)
    XCTAssertEqual(stack.state.height, 118)
    member.followed(at: 80 + 38 - 6)
    XCTAssertEqual(stack.state.fill, 0.5)
    XCTAssertEqual(stack.fill(of: member), 0.5)
    // Its first row gone up out of the list: scrolled away, all of it under.
    member.followed(at: nil)
    XCTAssertEqual(stack.state.fill, 1)
    XCTAssertEqual(stack.state.line, 38)
    XCTAssertEqual(stack.lineTop, 118)
  }

  func testAMemberInAKeptTabOutOfSightIsNeverLive() {
    let stack = stack()
    let behind = strip(in: stack, under: 300, inSight: false)
    let front = strip(in: stack, under: 0)
    XCTAssertEqual(stack.state.live, 1)
    XCTAssertEqual(stack.state.fill, 0)
    XCTAssertEqual(stack.fill(of: behind), 0)
    // The tab behind comes to the front, the other goes behind.
    behind.inSight = true
    front.inSight = false
    XCTAssertEqual(stack.state.live, 0)
    XCTAssertEqual(stack.state.fill, 1)
    XCTAssertEqual(stack.fill(of: behind), 1)
    XCTAssertEqual(stack.fill(of: front), 0)
  }

  func testAFoldedMemberIsNotLive() {
    let stack = stack()
    let member = strip(in: stack, under: 400)
    XCTAssertEqual(stack.state.fill, 1)
    // The `Collapsible` it is shuts: at once, before its height moves.
    member.folded = true
    XCTAssertEqual(stack.state.live, -1)
    XCTAssertEqual(stack.state.fill, 0)
    XCTAssertEqual(stack.state.height, 80)
    XCTAssertEqual(stack.fill(of: member), 0)
    member.folded = false
    XCTAssertEqual(stack.state.live, 0)
    XCTAssertEqual(stack.state.fill, 1)
  }

  func testAMemberNotLaidOutIsNotShown() {
    let stack = stack()
    let member = strip(in: stack, under: 400)
    member.drawn(nil)
    XCTAssertEqual(stack.state.live, -1)
    XCTAssertEqual(stack.state.fill, 0)
  }

  func testRemovingAMemberUpdatesTheState() {
    let stack = stack()
    let member = strip(in: stack, under: 400)
    XCTAssertEqual(stack.state.live, 0)
    stack.remove(member)
    XCTAssertEqual(stack.state.live, -1)
    XCTAssertEqual(stack.state.fill, 0)
    XCTAssertEqual(stack.state.height, 80)
    XCTAssertNil(member.stack)
    // Gone, it tells the stack nothing.
    member.folded = true
    XCTAssertEqual(stack.state.live, -1)
  }

  func testTheLiveScrollerIsTheFirstInSight() {
    let stack = stack()
    let behind = BloomChromeScroll()
    behind.inSight = false
    behind.scrolled(to: 400, pulls: false)
    stack.addScroll(behind)
    let front = BloomChromeScroll()
    stack.addScroll(front)
    front.scrolled(to: 36, pulls: false)
    XCTAssertEqual(stack.state.edge, 0.325)
    front.scrolled(to: 400, pulls: false)
    XCTAssertEqual(stack.state.edge, 0.65)
    stack.remove(front)
    XCTAssertEqual(stack.state.edge, 0)
  }

  func testTheToolbarKeepsItsRampAndCoversTheTitleWhileDocking() {
    let stack = stack()
    let scroll = BloomChromeScroll()
    stack.addScroll(scroll)
    for points in [0.0, 18, 36, 54, 72, 144, 36, 0] {
      scroll.scrolled(to: points, pulls: false)
      let progress = min(1, points / 72)
      let stops = BloomTopToolbarScrim.toolbarStops(height: 60, edge: stack.state.edge, fill: stack.state.fill)
      XCTAssertEqual(stops[1].location, 12 / 60, accuracy: 0.0001)
      XCTAssertEqual(stops[7].location, 0.5, accuracy: 0.0001)
      XCTAssertEqual(stops[7].opacity, 0.992 * 0.65 * progress, accuracy: 0.001)
      XCTAssertEqual(stops.last?.opacity, 0)
    }
    scroll.scrolled(to: 100, pulls: false)
    let member = strip(in: stack, under: 0)
    for under in 0...12 {
      member.followed(at: 80 + 38 - Double(under))
      let state = stack.state
      let stops = BloomTopToolbarScrim.toolbarStops(height: 60, edge: state.edge, fill: state.fill)
      XCTAssertEqual(stops[0].opacity, 0.65 + 0.35 * state.fill, accuracy: 0.001)
      XCTAssertEqual(stops.last?.opacity, state.fill)
      XCTAssertEqual(stops[7].opacity, state.fill + (1 - state.fill) * 0.65 * 0.992, accuracy: 0.001)
    }
    XCTAssertEqual(BloomTopToolbarScrim.stops(hold: 0)[8].opacity, 0.5)
  }

  /// A pull the app draws (`onPull`): the native bounce moves the content down, the strip with it, and the stretch is part of the foot, so
  /// the strip still rests on it and the floating line comes down with them.
  func testAPullsStretchMovesTheFootWithTheContent() {
    let stack = stack()
    let scroll = BloomChromeScroll()
    stack.addScroll(scroll)
    let member = BloomChromeMember()
    stack.pin(member)
    member.drawn(CGRect(x: 0, y: 104, width: 390, height: 38))
    member.followed(at: 142)
    scroll.scrolled(to: -24, pulls: true)
    XCTAssertEqual(stack.state.height, 142)
    XCTAssertEqual(stack.state.line, 38)
    XCTAssertEqual(stack.state.fill, 0)
    XCTAssertEqual(stack.lineTop, 142)
    // The system's own spinner: no stretch, the strip below the foot in the flow.
    scroll.scrolled(to: -24, pulls: false)
    XCTAssertEqual(stack.state.height, 80)
    XCTAssertEqual(stack.state.line, 62)
  }

  /// Top content (`.floatingContentAnchor()`, a composer under the strip): the line under it while it is on screen, under the held strip
  /// once it has gone up under it.
  func testTopContentHoldsTheLineWhileOnScreen() {
    let stack = stack()
    _ = strip(in: stack, under: 20)
    let composer = BloomChromeMember()
    stack.addContent(composer)
    composer.drawn(CGRect(x: 0, y: 140, width: 390, height: 80), follows: true)
    XCTAssertEqual(stack.state.line, 140)
    composer.drawn(CGRect(x: 0, y: 20, width: 390, height: 80), follows: true)
    XCTAssertEqual(stack.state.line, 38)
    stack.remove(composer)
    XCTAssertEqual(stack.state.line, 38)
  }
}
#endif
