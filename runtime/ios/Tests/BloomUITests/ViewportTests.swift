import Testing
@testable import BloomUI

// Viewport.bloom's `tv` on Swift: a TV is Apple TV, never the Mac or the iPhone these tests run on (a shared view chooses its TV
// structure by it, oxy's device sign-in among them).
@MainActor @Suite struct ViewportTests {
  @Test func aMacOrAPhoneIsNoTV() {
    #expect(!Viewport.shared.tv)
    #expect(!Viewport.isTV())
  }
}
