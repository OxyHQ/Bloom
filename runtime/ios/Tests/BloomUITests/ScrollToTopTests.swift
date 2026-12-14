// The one request that takes a page back to its very top (`BloomScrollTargets`, ScrollToTop.swift): the tab pressed again and
// `@Environment(\.scrollToTop)` make it to the page's own list, the first in sight, and it does nothing at the top.
#if canImport(SwiftUI)
import SwiftUI
import XCTest
@testable import BloomUI

@MainActor
final class ScrollToTopTests: XCTestCase {
  @MainActor private final class FakeList {
    var offset: Double
    var toTops = 0
    init(offset: Double) { self.offset = offset }
    func target() -> BloomScrollTargets.Target {
      BloomScrollTargets.Target(atTop: { self.offset <= 0.5 }, toTop: { self.toTops += 1; self.offset = 0 })
    }
  }

  func testAwayFromTheTopItGoesThereAndSaysSo() {
    let page = BloomScrollTargets()
    let list = FakeList(offset: 640)
    page.add(list.target())
    XCTAssertFalse(page.atTop)
    XCTAssertTrue(page.toTop())
    XCTAssertEqual(list.toTops, 1)
    // At the top there is nothing to do: the tab pressed again is then the screen's reselect.
    XCTAssertFalse(page.toTop())
    XCTAssertEqual(list.toTops, 1)
  }

  func testThePagesListIsTheFirstInSight() {
    let page = BloomScrollTargets()
    let kept = FakeList(offset: 300)
    let shown = FakeList(offset: 200)
    let keptTarget = kept.target()
    keptTarget.visible = false
    page.add(keptTarget)
    page.add(shown.target())
    XCTAssertTrue(page.toTop())
    XCTAssertEqual(shown.toTops, 1)
    XCTAssertEqual(kept.toTops, 0)
  }

  func testTheActionOutsideAPageDoesNothing() {
    BloomScrollToTopAction(page: nil)()
    let page = BloomScrollTargets()
    let list = FakeList(offset: 50)
    page.add(list.target())
    BloomScrollToTopAction(page: page)()
    XCTAssertEqual(list.toTops, 1)
  }
}
#endif
