#if canImport(SwiftUI) && canImport(AppKit)
import Testing
import SwiftUI
import AppKit
@testable import BloomUI

@Suite struct ChipRowTests {
  @Test @MainActor func theRowScrollsInsteadOfWrappingAndReservesSpaceForFocus() {
    let row = ChipRow {
      ForEach(0..<8, id: \.self) { _ in
        SwiftUI.Color.clear.frame(width: 80, height: 32)
      }
    }
    let host = NSHostingView(rootView: row)
    host.frame = NSRect(x: 0, y: 0, width: 220, height: 100)
    host.layoutSubtreeIfNeeded()
    #expect(abs(host.fittingSize.height - 40) <= 1)
    host.rootView = row.spacing(.sm).ringInset(.none).contentInset(.md).keyboardTaps(.handled)
    host.layoutSubtreeIfNeeded()
    #expect(abs(host.fittingSize.height - 32) <= 1)
  }
}
#endif
