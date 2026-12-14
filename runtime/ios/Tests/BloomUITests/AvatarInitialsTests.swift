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

  /// One rule on every platform: the picture, else the initials disc, else Bloom's person glyph (0.6 of the disc), never an empty disc.
  @Test func noPictureAndNoNameDrawsThePersonGlyph() throws {
    #expect(Avatar(nil).fallbackText == "")
    #expect(Avatar("", "   ").fallbackText == "")
    #expect(Avatar(nil, "  ana").fallbackText == "A")
    #expect(PersonGlyph.share == 0.6)
    // The muted ink red, every other role white: the glyph is the only red in the disc.
    let palette = BloomPalette(scheme: .light) { key in
      key == Tokens.Color.muted.themeKey ? BloomRGBA(red: 1, green: 0, blue: 0) : BloomRGBA(red: 1, green: 1, blue: 1)
    }
    func drawn(_ avatar: Avatar) throws -> Pixels {
      let renderer = ImageRenderer(content: avatar.environment(\.bloomPalette, palette))
      renderer.scale = 1
      let image = try #require(renderer.cgImage)
      return try #require(rgba(image))
    }
    // At 40 the glyph is 24 across, 8 in: its shoulders' band (the glyph's y 18 to 20) is at 26 to 28, the disc's fill above the head.
    let empty = try drawn(Avatar(nil).size(40))
    #expect(empty.at(20, 27) == [255, 0, 0, 255], "no person glyph in the disc")
    #expect(empty.at(20, 4) == [255, 255, 255, 255])
  }
}

/// An image's pixels as RGBA bytes, row by row from the top.
private struct Pixels {
  let bytes: [UInt8]
  let width: Int
  func at(_ x: Int, _ y: Int) -> [UInt8] { Array(bytes[(y * width + x) * 4..<(y * width + x) * 4 + 4]) }
}

private func rgba(_ image: CGImage) -> Pixels? {
  let width = image.width, height = image.height
  var bytes = [UInt8](repeating: 0, count: width * height * 4)
  let drawn = bytes.withUnsafeMutableBytes { buffer -> Bool in
    guard let context = CGContext(
      data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return false }
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    return true
  }
  return drawn ? Pixels(bytes: bytes, width: width) : nil
}
#endif
