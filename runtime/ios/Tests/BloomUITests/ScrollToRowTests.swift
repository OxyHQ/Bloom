// The sibling of the scroll-to-top request (`BloomScrollTargets.toRow`, ScrollToTop.swift): `@Environment(\.scrollTo)` takes the page's
// list that holds a row to that row, the first in sight that holds it, and does nothing (saying so) when no list holds it.
#if canImport(SwiftUI)
import SwiftUI
import XCTest
@testable import BloomUI

@MainActor
final class ScrollToRowTests: XCTestCase {
  @MainActor private final class FakeList {
    var rows: [AnyHashable]
    var went: [(AnyHashable, Bool)] = []
    init(_ rows: [AnyHashable]) { self.rows = rows }
    func target() -> BloomScrollTargets.Target {
      let made = BloomScrollTargets.Target(atTop: { true }, toTop: {}, toRow: { row, animated in self.went.append((row, animated)) })
      made.rows = rows
      return made
    }
  }

  func testTheListThatHoldsTheRowGoesToItAnimated() {
    let page = BloomScrollTargets()
    let other = FakeList(["x", "y"])
    let thread = FakeList(["m1", "m2", "m3"])
    page.add(other.target())
    page.add(thread.target())
    XCTAssertTrue(page.toRow("m2"))
    XCTAssertEqual(thread.went.map { $0.0 }, [AnyHashable("m2")])
    XCTAssertEqual(thread.went.map { $0.1 }, [true])
    XCTAssertTrue(other.went.isEmpty)
  }

  func testAnIdNoListHoldsMovesNothingAndSaysSo() {
    let page = BloomScrollTargets()
    let thread = FakeList(["m1"])
    let target = thread.target()
    page.add(target)
    XCTAssertFalse(page.toRow("m9"))
    XCTAssertTrue(thread.went.isEmpty)
    // Nothing is kept for later: the row that arrives afterwards (the list's rows change) is gone to only when it is asked for again.
    target.rows = ["m1", "m9"]
    XCTAssertTrue(thread.went.isEmpty)
    XCTAssertTrue(page.toRow("m9"))
    XCTAssertEqual(thread.went.map { $0.0 }, [AnyHashable("m9")])
  }

  func testTheListInSightIsAskedFirst() {
    let page = BloomScrollTargets()
    let kept = FakeList(["a"])
    let shown = FakeList(["a"])
    let keptTarget = kept.target()
    keptTarget.visible = false
    page.add(keptTarget)
    page.add(shown.target())
    XCTAssertTrue(page.toRow("a"))
    XCTAssertEqual(shown.went.count, 1)
    XCTAssertEqual(kept.went.count, 0)
  }

  func testARowIdThatIsNotAStringIsFoundByItsWords() {
    let page = BloomScrollTargets()
    let list = FakeList([AnyHashable(41), AnyHashable(42)])
    page.add(list.target())
    XCTAssertTrue(page.toRow("42"))
    XCTAssertEqual(list.went.map { $0.0 }, [AnyHashable(42)])
  }

  func testReduceMotionGoesThereAtOnce() {
    let page = BloomScrollTargets()
    let list = FakeList(["m1"])
    let target = list.target()
    target.reduceMotion = true
    page.add(target)
    XCTAssertTrue(page.toRow("m1"))
    XCTAssertEqual(list.went.map { $0.1 }, [false])
  }

  func testTheActionOutsideAPageDoesNothing() {
    XCTAssertFalse(BloomScrollToAction(page: nil)("m1"))
    let page = BloomScrollTargets()
    let list = FakeList(["m1"])
    page.add(list.target())
    XCTAssertTrue(BloomScrollToAction(page: page)("m1"))
    XCTAssertEqual(list.went.count, 1)
  }
}
#endif
