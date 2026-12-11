import XCTest

final class IslandInteraction: XCTestCase {
  func testAccessoryFromClippedIslandKeepsEditingInTheSameWindow() {
    let app = XCUIApplication()
    app.launchArguments.append("-keyboard-power")
    app.launch()
    let editor = app.textFields["Draft"]
    XCTAssertTrue(editor.waitForExistence(timeout: 15))
    editor.tap()
    editor.typeText("draft")
    let trigger = app.buttons["Power"]
    XCTAssertTrue(trigger.waitForExistence(timeout: 10))
    // The open accessory is modal: what is behind it leaves the accessibility tree until it closes.
    let triggerBottom = trigger.frame.maxY
    trigger.tap()
    let choice = app.buttons["Pick power"]
    XCTAssertTrue(choice.waitForExistence(timeout: 10), app.debugDescription)
    XCTAssertGreaterThan(choice.frame.midY, triggerBottom)
    XCTAssertTrue(choice.isHittable)
    choice.tap()
    XCTAssertTrue(trigger.isHittable)
    XCTAssertEqual(editor.value as? String, "draft")
    editor.typeText(" kept")
    XCTAssertEqual(editor.value as? String, "draft kept")
  }

  func testSettingsChoicePresentsOutsideRowAndWritesTheBoundValueOnce() {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments.append("-settings-select")
    app.launch()
    let trigger = app.buttons["choice-trigger"]
    XCTAssertTrue(trigger.waitForExistence(timeout: 15), app.debugDescription)
    XCTAssertEqual(trigger.label, "Language")
    XCTAssertEqual(trigger.value as? String, "legacy")
    XCTAssertGreaterThanOrEqual(trigger.frame.height, 44)
    trigger.tap()
    let option = app.buttons["Español"]
    XCTAssertTrue(option.waitForExistence(timeout: 10), app.debugDescription)
    XCTAssertGreaterThan(option.frame.midY, app.frame.midY)
    option.tap()
    let updated = expectation(for: NSPredicate(format: "exists == true AND value == %@", "Español"), evaluatedWith: trigger)
    wait(for: [updated], timeout: 10)
    XCTAssertEqual(app.staticTexts["choice-count"].label, "Changes 1")
    trigger.tap()
    XCTAssertTrue(option.waitForExistence(timeout: 10))
    XCTAssertTrue(option.isSelected)
    app.buttons["English"].tap()
    XCTAssertTrue(app.buttons["Lock choice"].waitForExistence(timeout: 10))
    app.buttons["Lock choice"].tap()
    XCTAssertFalse(trigger.isEnabled)
    XCTAssertEqual(trigger.value as? String, "English")
    XCTAssertEqual(app.staticTexts["choice-count"].label, "Changes 2")
  }

  func testNativeChildrenKeepTheirOwnActionsAndMoveWithTheirRows() {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments.append("-host-slots")
    app.launch()
    let first = app.buttons["First native action"]
    let second = app.buttons["Second native action"]
    let result = app.staticTexts["slot-result"]
    func waitForAction(_ name: String) {
      let receipt = expectation(for: NSPredicate(format: "label == %@", name), evaluatedWith: result)
      wait(for: [receipt], timeout: 10)
    }
    XCTAssertTrue(first.waitForExistence(timeout: 10), app.debugDescription)
    XCTAssertLessThan(first.frame.minY, second.frame.minY)
    first.tap()
    waitForAction("First native action")
    app.buttons["Swap hosted rows"].tap()
    XCTAssertLessThan(second.frame.minY, first.frame.minY)
    second.tap()
    waitForAction("Second native action")
    app.buttons["Remove first"].tap()
    XCTAssertFalse(first.exists)
    XCTAssertTrue(second.isHittable)
  }

  func testLocationTapAndHoldAreMutuallyExclusive() {
    let app = XCUIApplication()
    app.launchArguments.append("-test-map")
    app.launch()
    let map = app.buttons["Open location"]
    XCTAssertTrue(map.waitForExistence(timeout: 10))
    map.press(forDuration: 0.9)
    XCTAssertEqual(app.staticTexts["receipts"].label, "0 opens, 1 holds")
    map.tap()
    XCTAssertEqual(app.staticTexts["receipts"].label, "1 opens, 1 holds")
    let left = map.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5))
    let right = map.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5))
    left.press(forDuration: 0.05, thenDragTo: right)
    XCTAssertEqual(app.staticTexts["receipts"].label, "1 opens, 1 holds")
  }

  func testIconButtonKeepsItsDrawnTargetStatesAndEvent() {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments.append("-test-control")
    app.launch()
    let toggle = app.buttons["Toggle audio"]
    XCTAssertTrue(toggle.waitForExistence(timeout: 15), app.debugDescription)
    XCTAssertEqual(toggle.frame.width, 76, accuracy: 1)
    XCTAssertEqual(toggle.frame.height, 76, accuracy: 1)
    XCTAssertFalse(toggle.isEnabled)
    let disabledFace = toggle.screenshot().pngRepresentation
    app.buttons["Enable control"].tap()
    XCTAssertNotEqual(toggle.screenshot().pngRepresentation, disabledFace)
    XCTAssertTrue(toggle.isEnabled)
    XCTAssertFalse(toggle.isSelected)
    toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.23, dy: 0.5)).tap()
    XCTAssertTrue(toggle.isSelected)
  }

  func testAnIntrinsicPanelFitsTheActualWidthContentAndTextScale() {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments.append("-measure")
    app.launch()
    let width = app.staticTexts["measured-width"]
    let height = app.staticTexts["measured-height"]
    func waitForWidth(_ value: String) {
      let expected = expectation(for: NSPredicate(format: "label == %@", value), evaluatedWith: width)
      wait(for: [expected], timeout: 10)
    }
    func points() -> Int { Int(height.label) ?? 0 }
    func waitForHeight(_ change: @escaping (Int) -> Bool) {
      let condition = NSPredicate { element, _ in
        guard let label = (element as? XCUIElement)?.label, let value = Int(label) else { return false }
        return change(value)
      }
      let expected = expectation(for: condition, evaluatedWith: height)
      wait(for: [expected], timeout: 10)
    }
    waitForWidth("280")
    let wide = points()
    XCTAssertGreaterThan(wide, 0)
    app.buttons["Change width"].tap()
    waitForWidth("126")
    let narrow = points()
    XCTAssertGreaterThan(narrow, wide)
    app.buttons["Change content"].tap()
    waitForHeight { $0 > 0 && $0 < narrow }
    let short = points()
    XCTAssertGreaterThan(short, 0)
    XCTAssertLessThan(short, narrow)
    app.buttons["Large text"].tap()
    waitForHeight { $0 > short }
  }

  func testTextEntryAndSubmittingDeliverTheEditedValue() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments.append("-test-form")
    app.launch()
    let source = app.textFields["Source"]
    XCTAssertTrue(source.waitForExistence(timeout: 15), app.debugDescription)
    source.tap()
    source.typeText("skill-file")
    let save = app.buttons["Import"]
    XCTAssertTrue(save.isEnabled)
    save.tap()
    XCTAssertEqual(app.staticTexts["saved-value"].label, "skill-file")
  }

  func testNativeRowsKeepTheirEventsAfterReordering() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launch()
    let first = app.buttons["First choice"]
    let second = app.buttons["Second choice"]
    XCTAssertTrue(first.waitForExistence(timeout: 15), app.debugDescription)
    XCTAssertTrue(second.isHittable)
    XCTAssertEqual(first.frame.height, 30, accuracy: 1)
    XCTAssertLessThan(first.frame.minY, second.frame.minY)
    second.tap()
    XCTAssertEqual(app.staticTexts["last-pick"].label, "Picked b")
    app.buttons["Reorder"].tap()
    XCTAssertLessThan(second.frame.minY, first.frame.minY)
    first.tap()
    XCTAssertEqual(app.staticTexts["last-pick"].label, "Picked a")
    app.buttons["Other conversation"].tap()
    XCTAssertEqual(app.staticTexts["second-pick"].label, "Picked other")
    XCTAssertEqual(app.staticTexts["last-pick"].label, "Picked a")
  }
}
