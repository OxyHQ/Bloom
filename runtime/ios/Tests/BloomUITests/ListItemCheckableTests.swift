// `ListItem(…).checkable($picked)` on iOS: a press of the row toggles it while the list selects or when the row has no press of its own,
// else the press is the row's (as `rows.ts` and `ListItem.kt` decide); the row draws with its checkbox in every state.
#if canImport(SwiftUI)
import SwiftUI
import Testing
import Bloom
@testable import BloomUI

@MainActor @Suite struct ListItemCheckableTests {
  final class Box { var on = false }

  @Test func aPressTogglesTheRowWhileItSelectsOrHasNoPressOfItsOwn() {
    let box = Box()
    let picked = Binding(get: { box.on }, set: { box.on = $0 })
    #expect(ListItem("Ana").checkable(picked).pressToggles)
    #expect(!ListItem("Ana").checkable(picked).bloomOnPress {}.pressToggles)
    #expect(ListItem("Ana").checkable(picked).bloomOnPress {}.selecting(true).pressToggles)
    #expect(!ListItem("Ana").bloomOnPress {}.pressToggles)
    #expect(!ListItem("Ana").selecting(true).pressToggles)
  }

  @Test func theRowDrawsWithItsCheckboxInEveryState() {
    let box = Box()
    let picked = Binding(get: { box.on }, set: { box.on = $0 })
    for on in [false, true] {
      box.on = on
      for selecting in [false, true] {
        let row = ListItem("Ana").supporting("@ana").prefix(Text("A")).checkable(picked).selecting(selecting).selectionLabel("Pick Ana")
        _ = row.body
        _ = ListItem("Luis").checkable(picked).bloomOnPress {}.body
      }
    }
  }
}
#endif
