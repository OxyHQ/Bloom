#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct HeaderTests {
  @Test func aFloatingHeaderDefaultsToTheSystemScrollEdge() {
    let header = Header("Explore")
    #expect(header.presentationStyle == .floating)
    #expect(header.edge == .auto)
    let bar = header.presentation(.bar).bloomScrollEdge(.none)
    #expect(bar.presentationStyle == .bar && bar.edge == .none)
    #expect(header.presentationStyle == .floating && header.edge == .auto)
  }

  @Test func leadingAndTrailingGroupsRetainTheirControls() {
    let header = Header("Explore")
      .bloomToolbarLeading(BloomUI.Button("Back"))
      .bloomToolbar(BloomUI.Button("Search"), BloomUI.Icon(.search))
    #expect(header.leading.count == 1)
    #expect(header.trailing.count == 2)
  }
}
#endif
