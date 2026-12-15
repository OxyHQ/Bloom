#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@MainActor @Suite struct SectionDividerTests {
  @Test func separatorsOnlyPaintBetweenRowsAndFollowReadingDirection() throws {
    let palette = BloomPalette(scheme: .light) { role in
      role == Tokens.Color.foreground.themeKey ? BloomRGBA(red: 1, green: 0, blue: 0) : BloomRGBA(red: 1, green: 1, blue: 1)
    }
    func pixels(_ mode: Tokens.GroupedSeparator, _ direction: LayoutDirection) throws -> (Int, [UInt8]) {
      let section = GroupedSection {
        ForEach(0..<3, id: \.self) { _ in SwiftUI.Color.white.frame(height: 36) }
      }.separator(mode).frame(width: 120).background(SwiftUI.Color.yellow)
        .environment(\.bloomPalette, palette).environment(\.layoutDirection, direction)
      let renderer = ImageRenderer(content: section)
      renderer.scale = 1
      let image = try #require(renderer.cgImage)
      var result = [UInt8](repeating: 0, count: image.width * image.height * 4)
      try result.withUnsafeMutableBytes { buffer in
        let context = try #require(CGContext(data: buffer.baseAddress, width: image.width, height: image.height,
          bitsPerComponent: 8, bytesPerRow: 4 * image.width, space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
      }
      return (image.height, result)
    }
    let (height, ltr) = try pixels(.line, .leftToRight)
    #expect(height == 126)
    #expect(try pixels(.none, .leftToRight).0 == 124)
    #expect(try pixels(.space, .leftToRight).0 == 128)
    let (_, rtl) = try pixels(.line, .rightToLeft)
    func red(_ bytes: [UInt8], _ x: Int, _ y: Int) -> Bool {
      let offset = (120 * y + x) * 4
      return Int(bytes[offset]) - Int(bytes[offset + 1]) > 20 && bytes[offset + 1] == bytes[offset + 2]
    }
    for y in [36, 73] {
      #expect(!red(ltr, 14, y) && red(ltr, 20, y) && red(ltr, 102, y))
      #expect(red(rtl, 14, y) && red(rtl, 102, y) && !red(rtl, 108, y))
      #expect(!red(ltr, 56, y - 1) && !red(ltr, 56, y + 1))
    }
  }
}
#endif
