import Testing
@testable import BloomUI

// Viewport.bloom's `tv` on Swift: a TV is Apple TV, never the Mac or the iPhone these tests run on (a shared view chooses its TV
// structure by it, oxy's device sign-in among them).
@MainActor @Suite struct ViewportTests {
  @Test func minimumHeightUsesTheVerticalDimensionAndIncludesTheThreshold() {
    let size = Viewport.dimensions()
    #expect(Viewport.shared.fitsHeight(size.height))
    #expect(!Viewport.shared.fitsHeight(size.height + 1))
    #expect(Viewport.shared.fits(size.width))
    #expect(!Viewport.shared.fits(size.width + 1))
  }

  @Test func aMacOrAPhoneIsNoTV() {
    #expect(!Viewport.shared.tv)
    #expect(!Viewport.isTV())
  }
}
