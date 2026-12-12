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

  /// With no `.size`, the spec's default (`spec.nodes.avatar.defaults.size`): xl, 40, as on the web and Android.
  @Test func anAvatarWithNoSizeIsTheSpecsDefault() {
    #expect(Scale.avatarDefaultSize == .xl)
    #expect(Avatar(nil, "Ana").diameter == 40)
  }

  /// Past the rungs the diameter is the app's (an application's 64 logo), and the letter is the kit's scale on every host.
  @Test func aDiameterPastTheRungsIsDrawnAtItsSizeWithTheKitsLetter() throws {
    let logo = Avatar(nil, "Console").size(64)
    #expect(logo.diameter == 64)
    let side = 56
    #expect(Avatar(nil, "Console").size(side).diameter == 56)
    let image = try #require(ImageRenderer(content: logo).cgImage)
    #expect(image.width == 64 && image.height == 64)
    #expect([20, 24, 32, 40, 64, 96].map { Initials.letterSize($0) } == [10, 12, 16, 18, 29, 43])
  }
}
#endif
