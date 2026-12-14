// `Collapsible` on SwiftUI (`Nodes/Collapsible.swift`): its box is its content's height times how far it is open, so what is under it
// follows in flow while it opens and shuts, and it takes no room shut.
#if canImport(SwiftUI) && canImport(AppKit)
import AppKit
import SwiftUI
import XCTest
@testable import BloomUI

@MainActor
final class CollapsibleTests: XCTestCase {
  private func height(_ view: some View) -> CGFloat {
    let host = NSHostingView(rootView: view.frame(width: 200))
    host.layoutSubtreeIfNeeded()
    return host.fittingSize.height
  }

  private func strip(_ progress: Double) -> some View {
    CollapsibleReveal(progress: progress) { Color.clear.frame(height: 38) }
  }

  func testShutItTakesNoRoom() {
    XCTAssertEqual(height(strip(0)), 0, accuracy: 0.5)
  }

  func testOpeningItIsItsContentsHeightTimesHowFarItIsOpen() {
    XCTAssertEqual(height(strip(0.5)), 19, accuracy: 0.5)
    XCTAssertEqual(height(strip(1)), 38, accuracy: 0.5)
  }

  func testWhatIsUnderItFollowsIt() {
    let page = { (progress: Double) in
      VStack(spacing: 0) {
        self.strip(progress)
        Color.clear.frame(height: 100)
      }
    }
    XCTAssertEqual(height(page(0)), 100, accuracy: 0.5)
    XCTAssertEqual(height(page(1)), 138, accuracy: 0.5)
  }

  func testDrawnOpenItIsWholeFromItsFirstFrame() {
    XCTAssertEqual(height(Collapsible(true) { Color.clear.frame(height: 38) }), 38, accuracy: 0.5)
    XCTAssertEqual(height(Collapsible(false) { Color.clear.frame(height: 38) }), 0, accuracy: 0.5)
  }
}
#endif
