#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import Bloom
@testable import BloomUI

/// BloomUI's ChartCards on iOS (the iOS apps job, 2026-12-17): a `Picker` of `Option`s (AreaChartCard's period) and a `Meter`'s
/// `.barCorner` (BarListCard's rows), as the Swift backend writes them.
@MainActor @Suite struct SelectNodesTests {
  @Test func anEmptySelectionOnlyDeliversChosenOptions() {
    var code: String?
    let binding = bloomPickerBinding(get: { code }, set: { (value: String) in code = value })
    _ = Picker(binding) { Option("DE", "Germany") }.placeholder("Country")
    #expect(binding.wrappedValue == nil)
    binding.wrappedValue = "DE"
    #expect(code == "DE")
    binding.wrappedValue = nil
    #expect(code == "DE")
  }

  @Test func aPickerTakesItsOptionsAsChildrenOrAsABuilder() {
    let selection = Binding.constant("a")
    let ranges = ["a", "b"]
    _ = Picker(selection) {
      ForEach(Array(ranges.enumerated()), id: \.offset) { _, r in
        Option(r, r.uppercased())
      }
    }
    .size(.sm)
    _ = Picker(selection, Option("a", "A"), Option("b", "B").bloomDisabled(true))
      .placeholder("Pick")
      .presented(.constant(false))
      .bloomDisabled(false)
    // An option says whether it is the chosen one through the picker's scope, and choosing sets the binding.
    var chosen = "a"
    let scope = BloomPickerScope(
      place: .list, isChosen: { ($0 as? String) == chosen }, choose: { if let next = $0 as? String { chosen = next } }, disabled: false)
    #expect(scope.isChosen("a") && !scope.isChosen("b"))
    scope.choose("b")
    #expect(chosen == "b")
  }

  @Test func aMetersCornerIsItsTokenAtMostHalfItsThickness() {
    #expect(ProgressBar(0.5).barCorner(.sm).corner == Tokens.Corner.sm.value)
    #expect(Meter(0.5).barCorner(4).corner == 4)
    #expect(ProgressBar(0.5).corner == nil)
    let bar = CGRect(x: 0, y: 0, width: 200, height: 36)
    #expect(meterCornerRadius(nil, in: bar) == 18)
    #expect(meterCornerRadius(6, in: bar) == 6)
    #expect(meterCornerRadius(Tokens.Corner.full.value, in: bar) == 18)
  }
}
#endif
