import XCTest

final class IslandInteraction: XCTestCase {
  func testNativeRowsKeepTheirEventsAfterReordering() throws {
    let app = XCUIApplication()
    app.launch()
    let first = app.buttons["First choice"]
    let second = app.buttons["Second choice"]
    XCTAssertTrue(first.waitForExistence(timeout: 10))
    XCTAssertTrue(second.isHittable)
    XCTAssertEqual(first.frame.height, 30, accuracy: 1)
    XCTAssertLessThan(first.frame.minY, second.frame.minY)
    second.tap()
    XCTAssertEqual(app.staticTexts["last-pick"].label, "Picked b")
    app.buttons["Reorder"].tap()
    XCTAssertLessThan(second.frame.minY, first.frame.minY)
    first.tap()
    XCTAssertEqual(app.staticTexts["last-pick"].label, "Picked a")
  }
}
