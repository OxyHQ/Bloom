#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

/// The spec's `lengths`: one type for a token, a share of the parent and points, as the DOM and Compose read them.
@Suite @MainActor struct LengthTests {
  @Test func aLengthIsATokenAShareOrPoints() {
    #expect(Tokens.Length.md.measure == .points(12))
    #expect(Tokens.Length("2xl").measure == .points(24))
    #expect(Tokens.Length("-sm").measure == .points(-8))
    #expect(Tokens.Length("44").measure == .points(44))
    #expect(Tokens.Length("20px").measure == .points(20))
    #expect(Tokens.Length("55%").measure == .fraction(0.55))
    #expect(Tokens.Length("1/2").measure == .fraction(0.5))
    #expect(Tokens.Length("3/8").measure == .fraction(0.375))
    #expect(Tokens.Length.full.measure == .fraction(1))
    #expect(Tokens.Length.fit.measure == .fit)
    #expect(Tokens.Length.auto.measure == .auto)
    let twelve: Tokens.Length = 12.0
    let half: Tokens.Length = 0.5
    #expect(twelve == .md)
    #expect(half.measure == .points(0.5))
    #expect(Tokens.Length(rawValue: "wide") == nil)
    #expect(Tokens.Length("100%") == .full)
    #expect(Tokens.Length("55%").value == 0)
    #expect(Tokens.Length("55%").rawValue == "55%")
  }

  /// `Space`, `Padding`, `Margin`… are the one length: a `Space` an app declares holds `"55%"`, as on Android and the web.
  @Test func everyLengthSetIsTheOneType() {
    let space: Tokens.Space = "55%"
    let padding: Tokens.Padding = space
    let margin: Tokens.Margin = .auto
    #expect(padding.fraction == 0.55)
    #expect(margin == Tokens.Length.auto)
    #expect(Tokens.Space.lg.value == 16)
  }

  /// A frame's share is of the room the parent offers (CSS's `width: 55%`, Compose's `fillMaxWidth(0.55f)`), beside a height in
  /// points, a token or another share.
  @Test func aShareFrameTakesThatShareOfTheParent() throws {
    let width: Tokens.Space = "55%"
    for (view, expected) in [
      (AnyView(SwiftUI.Color.red.bloomFrame(width: width, height: 10)), (110, 10)),
      (AnyView(SwiftUI.Color.red.bloomFrame(width: "1/4", height: .md)), (50, 12)),
      (AnyView(SwiftUI.Color.red.bloomFrame(width: .full, height: "1/2")), (200, 50)),
    ] {
      let row = BloomUI.HStack(alignment: .start, spacing: .none) { view }.frame(width: 200, height: 100, alignment: .topLeading)
      let image = try #require(ImageRenderer(content: row).cgImage)
      #expect(image.width == 200)
      let red = try redExtent(image)
      #expect(red.0 == expected.0, "\(red) \(expected)")
      #expect(red.1 == expected.1)
    }
  }

  /// A share beside a sibling in a row: the sibling starts where the share ends, though the row hugs its children.
  @Test func aShareMakesRoomForItsSiblings() throws {
    let row = BloomUI.HStack(alignment: .start, spacing: .none) {
      SwiftUI.Color.red.bloomFrame(width: "1/2", height: 10)
      SwiftUI.Color.red.frame(width: 20, height: 10)
      SwiftUI.Color.blue.frame(width: 20, height: 10)
    }.frame(width: 200, height: 10, alignment: .leading)
    let image = try #require(ImageRenderer(content: row).cgImage)
    #expect(try redExtent(image).0 == 120)
  }

  /// `.frame(maxWidth: "1/2")`: no wider than half the parent, the content still hugging its own width below it.
  @Test func aShareBoundCapsTheContent() throws {
    let wide = SwiftUI.Color.red.frame(idealWidth: 400, maxWidth: .infinity).frame(height: 10).bloomFrame(maxWidth: "1/2")
    let row = SwiftUI.HStack(spacing: 0) { wide; Spacer(minLength: 0) }.frame(width: 200, height: 10)
    let image = try #require(ImageRenderer(content: row).cgImage)
    #expect(try redExtent(image).0 == 100)
  }

  /// The width and height of the red pixels from the top-leading corner.
  private func redExtent(_ image: CGImage) throws -> (Int, Int) {
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    try pixels.withUnsafeMutableBytes { bytes in
      let context = try #require(CGContext(data: bytes.baseAddress, width: image.width, height: image.height,
        bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    // The buffer's first row is the image's top.
    func red(_ x: Int, _ y: Int) -> Bool {
      let i = (y * image.width + x) * 4
      return pixels[i] > 200 && pixels[i + 1] < 60
    }
    let w = (0..<image.width).prefix { red($0, 0) }.count
    let h = (0..<image.height).prefix { red(0, $0) }.count
    return (w, h)
  }
}
#endif
