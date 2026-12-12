#if canImport(SwiftUI)
import Testing
@testable import BloomUI

/// A dialog's buttons as the web's (runtime.test.ts's "a closing action dismisses, and runs once the dialog has closed, after
/// onDismissed") and Android's (DialogActionsConformance.kt): a closing button's action runs once the dialog has gone, after `.onDismissed`,
/// in press order; one with `shouldCloseOnPress: false` runs at once and leaves it up.
@Test @MainActor func aClosingDialogButtonRunsItsActionOnceTheDialogHasGoneAfterOnDismissed() {
  var log: [String] = []
  var open = true
  let actions = DialogActions()
  let dismissed: @MainActor () -> Void = { log.append("dismissed") }

  actions.press(closes: true, action: { log.append("save") }) { open = false; log.append("close") }
  #expect(log == ["close"])
  #expect(!open)
  actions.gone(dismissed)
  #expect(log == ["close", "dismissed", "save"])
  actions.gone(dismissed)
  #expect(log == ["close", "dismissed", "save", "dismissed"])

  log = []; open = true
  actions.press(closes: false, action: { log.append("copy") }) { open = false; log.append("close") }
  #expect(log == ["copy"])
  #expect(open)

  log = []
  actions.press(closes: true, action: { log.append("first") }) { log.append("close") }
  actions.press(closes: true, action: { log.append("second") }) { log.append("close") }
  actions.gone(dismissed)
  #expect(log == ["close", "close", "dismissed", "first", "second"])
}
#endif
