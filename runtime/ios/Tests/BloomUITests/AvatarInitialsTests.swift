#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@MainActor @Suite struct AvatarInitialsTests {
  @Test func explicitContactLettersKeepTheirCaseAndExactNumericDiameter() throws {
    let avatar = Avatar(nil, "Ana Gómez", initials: " AG ", initialsBackground: "#00FF00",
      initialsForeground: "#000000").size(44)
    #expect(avatar.fallbackText == "AG")
    let image = try #require(ImageRenderer(content: avatar).cgImage)
    #expect(image.width == 44 && image.height == 44)
    #expect(Avatar(nil, "🧑🏽‍🚀 Explorer", initials: " ").fallbackText == "🧑🏽‍🚀")
    #expect(Avatar(nil, "Ana").size(.sm).diameter == Double(Tokens.AvatarSize.sm.value))
  }
}
#endif
