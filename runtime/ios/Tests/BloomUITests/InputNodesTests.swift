#if canImport(SwiftUI)
import XCTest
import Foundation
import Bloom
@testable import BloomUI

final class InputNodesTests: XCTestCase {
  func testOtpKeepsDigitsUpToLength() {
    XCTAssertEqual(BloomOtp.clean("12-34 5678", characters: .numeric, length: 6), "123456")
    XCTAssertEqual(BloomOtp.clean("ab1-c2", characters: .alphanumeric, length: 8), "AB1C2")
    XCTAssertEqual(BloomOtp.clean("é1", characters: .alphanumeric, length: 4), "1")
  }

  func testOtpGroupGaps() {
    XCTAssertEqual(BloomOtp.gapBefore(0, groupSize: 3), 0)
    XCTAssertEqual(BloomOtp.gapBefore(1, groupSize: 3), 8)
    XCTAssertEqual(BloomOtp.gapBefore(3, groupSize: 3), 20)
    XCTAssertEqual(BloomOtp.gapBefore(3, groupSize: nil), 8)
  }

  func testInputLimit() {
    XCTAssertEqual(BloomInputText.limited("password", to: 4), "pass")
    XCTAssertEqual(BloomInputText.limited("pw", to: nil), "pw")
  }

  func testPhoneCountries() {
    let us = PhoneCountry.all.first { $0.iso2 == "US" }
    XCTAssertEqual(us?.dial, "1")
    XCTAssertEqual(us?.flag, "🇺🇸")
    XCTAssertGreaterThan(PhoneCountry.all.count, 200)
    XCTAssertEqual(BloomPhone.normalized(" es "), "ES")
    XCTAssertEqual(BloomPhone.normalized(""), "US")
    XCTAssertEqual(PhoneCountry(iso2: "ES-CT", name: "", dial: "").flag, "")
  }

  func testDatePickerWordsAndChip() {
    XCTAssertEqual(BloomDatePicker.messages(for: "es-ES").apply, "Aplicar")
    XCTAssertEqual(BloomDatePicker.messages(for: "xx").cancel, "Cancel")
    var c = DateComponents()
    c.year = 2026; c.month = 9; c.day = 6; c.hour = 12
    let day = BloomDatePickerTestCalendar.date(c)
    XCTAssertEqual(BloomDatePicker.chip(day), "06/09/2026")
  }

  func testMonthGrid() {
    var c = DateComponents()
    c.year = 2026; c.month = 2; c.day = 10; c.hour = 12
    let grid = BloomDatePicker.monthGrid(BloomDatePickerTestCalendar.date(c), weekStart: 0)
    // February 2026 begins on a Sunday: four full weeks.
    XCTAssertEqual(grid.count, 4)
    XCTAssertNotNil(grid[0][0])
    XCTAssertEqual(grid.flatMap { $0 }.compactMap { $0 }.count, 28)
    let mondayFirst = BloomDatePicker.monthGrid(BloomDatePickerTestCalendar.date(c), weekStart: 1)
    XCTAssertEqual(mondayFirst.count, 5)
    XCTAssertNil(mondayFirst[0][0])
  }

  func testDisabledDays() {
    var c = DateComponents()
    c.year = 2026; c.month = 3; c.day = 10; c.hour = 9
    let day = BloomDatePickerTestCalendar.date(c)
    XCTAssertTrue(BloomDatePicker.isDisabled(day, min: day.addingTimeInterval(86_400), max: nil, unavailable: nil))
    XCTAssertFalse(BloomDatePicker.isDisabled(day, min: day.addingTimeInterval(3_600), max: nil, unavailable: nil))
    XCTAssertTrue(BloomDatePicker.isDisabled(day, min: nil, max: nil, unavailable: { _ in true }))
  }

  func testSelectionMetrics() {
    XCTAssertEqual(BloomTabsMetrics.countText(5), "5")
    XCTAssertEqual(BloomTabsMetrics.countText(120), "99+")
    XCTAssertEqual(BloomTabsMetrics.trigger(.underline).x, 10)
    XCTAssertEqual(BloomTabsMetrics.trigger(.pill).y, 5)
    XCTAssertEqual(BloomCheckboxMetrics.box(.lg), 20)
    XCTAssertEqual(BloomCheckboxMetrics.gap(.sm), 6)
    XCTAssertEqual(BloomCheckboxMetrics.stateWord(on: false, indeterminate: true), "mixed")
    XCTAssertEqual(BloomSegmentedMetrics.dividerOpacity(dark: true), 0.2)
    XCTAssertEqual(BloomListItemMetrics.minHeight(.compact), 30)
    XCTAssertEqual(BloomListItemMetrics.paddingX(.comfortable), 10)
  }

  func testDialogButtonsAndPadding() {
    let cancel = DialogButton.with { $0.label = "Cancel"; $0.color = "cancel" }
    XCTAssertEqual(cancel.look.style, .subtle)
    XCTAssertEqual(cancel.look.tint, .neutral)
    XCTAssertEqual(DialogButton.with { $0.color = .destructive }.look.tint, .danger)
    XCTAssertEqual(DialogButton().look.style, .solid)
    XCTAssertEqual(BloomDialogMetrics.paddingCorrection(0), -BloomSheetMetrics.padding)
  }
}

private enum BloomDatePickerTestCalendar {
  static func date(_ c: DateComponents) -> Date {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = .current
    return cal.date(from: c)!
  }
}
#endif
