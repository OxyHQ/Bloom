#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@MainActor @Suite struct PresentedMenuTests {
  @Test func selectingUpdatesTheOwnerBeforeTheAction() {
    var open = true
    var selected = "all"
    var presses = 0
    let shown = Binding(get: { open }, set: { open = $0 })
    let value = Binding(get: { selected }, set: { selected = $0 })
    let row = BloomMenuItem("Recent").tag("recent").bloomOnPress {
      #expect(!open)
      #expect(selected == "recent")
      presses += 1
    }
    _ = BloomPlatformMenu(SwiftUI.Text("Filter")) { row }.presented(shown).menuWidth(304)
    row.select(presentation: shown, selection: value)
    #expect(presses == 1)
  }

  @Test func unavailableRowsDoNothingAndKeepOpenWorksWithABinding() {
    var open = true
    var calls = 0
    let shown = Binding(get: { open }, set: { open = $0 })
    let row = BloomMenuItem("Edit").bloomOnPress { calls += 1 }
    row.bloomDisabled().select(presentation: shown, selection: nil)
    #expect(open && calls == 0)
    row.keepOpen().select(presentation: shown, selection: nil)
    #expect(open && calls == 1)
    row.select(presentation: nil, selection: nil)
    #expect(calls == 2)
  }
}
#endif
