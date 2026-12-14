#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct FlexSizingTests {
  @Test func anUpperBoundFitsSmallContentAndWrapsLongContent() throws {
    func image(_ text: String) throws -> CGImage {
      try #require(ImageRenderer(content: SwiftUI.Text(verbatim: text).bloomFrame(maxWidth: 100)).cgImage)
    }
    let short = try image("OK")
    let long = try image(Array(repeating: "message", count: 6).joined(separator: " "))
    #expect(short.width < 40)
    #expect(long.width <= 100)
    #expect(long.height > short.height)
  }

  @Test func aFullWidthAspectRatioTakesTheFinalWidthInALeadingColumn() throws {
    for width in [100, 190, 260] {
      let row = BloomUI.VStack(alignment: .leading, spacing: .none) {
        SwiftUI.Color.red.bloomFrame(width: .full).bloomAspectRatio(2)
          .bloomMargin(.top, .sm)
      }.frame(width: CGFloat(width))
      let image = try #require(ImageRenderer(content: row).cgImage)
      #expect(image.width == width)
      #expect(image.height == width / 2 + Int(Tokens.Space.sm.value))
    }
  }

  /// A full-width child widens the leading column around it (SwiftUI's and Compose's rule): the sign-in sheet's
  /// "Continue with Oxy" and its divider span the sheet, not the widest word.
  @Test func aFullWidthChildWidensTheLeadingColumnAroundIt() throws {
    let sheet = BloomUI.VStack(alignment: .leading, spacing: .none) {
      BloomUI.VStack(alignment: .leading, spacing: .none) {
        SwiftUI.Color.red.frame(width: 10, height: 4)
        SwiftUI.Color.green.frame(height: 4).bloomFrame(width: .full)
      }
    }.frame(width: 120)
    let image = try #require(ImageRenderer(content: sheet).cgImage)
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    try pixels.withUnsafeMutableBytes { bytes in
      let context = try #require(CGContext(data: bytes.baseAddress, width: image.width, height: image.height,
        bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    #expect(image.width == 120)
    // The green rule's last column, on the bottom row.
    #expect(pixels[((image.height - 1) * image.width + 119) * 4 + 1] > 100)
  }

  @Test func numericFlexSharesTheRowAfterAnotherModifierSetsShrink() throws {
    let row = BloomUI.HStack(alignment: .center, spacing: .none) {
      SwiftUI.Color.red.frame(height: 4).bloomFlex("1").bloomShrink(.normal)
      SwiftUI.Color.green.frame(height: 4).bloomFlex(.one)
    }.frame(width: 80)
    let image = try #require(ImageRenderer(content: row).cgImage)
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    try pixels.withUnsafeMutableBytes { bytes in
      let context = try #require(CGContext(data: bytes.baseAddress, width: image.width, height: image.height,
        bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    #expect(image.width == 80)
    #expect(pixels[39 * 4] > pixels[39 * 4 + 1])
    #expect(pixels[40 * 4 + 1] > pixels[40 * 4])
  }

  @Test func spacerPushesTheTrailingViewToTheEdge() throws {
    let row = BloomUI.HStack(alignment: .center) {
      SwiftUI.Spacer(minLength: 0).bloomGrow()
      SwiftUI.Color.red.frame(width: 10, height: 4)
    }.frame(width: 100)
    let image = try #require(ImageRenderer(content: row).cgImage)
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    let space = CGColorSpaceCreateDeviceRGB()
    try pixels.withUnsafeMutableBytes { data in
      let context = try #require(CGContext(data: data.baseAddress, width: image.width, height: image.height,
        bitsPerComponent: 8, bytesPerRow: image.width*4, space: space,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    #expect(pixels[3] == 0)
    #expect(pixels[(image.width - 1)*4 + 3] == 255)
  }

  /// `.flex("1").basis("64")` beside `.flex("1")` (oxy's account dialog): the basis is over the flex's 0, so the row's 160 minus 64
  /// is shared equally: 48 and 112.
  @Test func aBasisStartsTheShareFromItsLength() throws {
    let row = BloomUI.HStack(alignment: .center, spacing: .none) {
      SwiftUI.Color.red.frame(height: 4).bloomFlex("1")
      SwiftUI.Color.green.frame(height: 4).bloomFlex("1").bloomBasis("64")
    }.frame(width: 160)
    let image = try #require(ImageRenderer(content: row).cgImage)
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    try pixels.withUnsafeMutableBytes { bytes in
      let context = try #require(CGContext(data: bytes.baseAddress, width: image.width, height: image.height,
        bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    #expect(image.width == 160)
    #expect(pixels[47 * 4] > pixels[47 * 4 + 1])
    #expect(pixels[48 * 4 + 1] > pixels[48 * 4])
  }
}
#endif
