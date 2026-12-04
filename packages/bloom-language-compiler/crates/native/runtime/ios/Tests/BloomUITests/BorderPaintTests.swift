#if canImport(SwiftUI)
import CoreGraphics
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct BorderPaintTests {
  @Test func fractionalBorderIsAContinuousRingAtDeviceScale() throws {
    let ring = SwiftUI.Color.clear.frame(width: 20, height: 20)
      .bloomBorder(BloomColor(hex: "#FFFFFF"), 1.5)
      .bloomCorner(.full)
    let renderer = ImageRenderer(content: ring)
    renderer.scale = 4
    let image = try #require(renderer.cgImage)
    let side = 80
    #expect(image.width == side && image.height == side)
    var pixels = [UInt8](repeating: 0, count: side * side)
    try pixels.withUnsafeMutableBytes { bytes in
      let context = try #require(CGContext(data: bytes.baseAddress, width: side, height: side,
        bitsPerComponent: 8, bytesPerRow: side, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue))
      context.setFillColor(gray: 0, alpha: 1)
      context.fill(CGRect(x: 0, y: 0, width: side, height: side))
      context.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
    }
    // The 1.5-point ring is six physical pixels thick. Check its entire perimeter,
    // clear corners and centre so a square or clipped hairline cannot pass.
    let radius = 37.0, centre = 40.0
    for degrees in stride(from: 0, to: 360, by: 5) {
      let angle = Double(degrees) * .pi / 180
      let x = Int(centre + radius * cos(angle)), y = Int(centre + radius * sin(angle))
      #expect(pixels[y * side + x] > 240)
    }
    #expect(pixels[0] == 0 && pixels[40 * side + 40] == 0)
    #expect(pixels[40 * side + 5] > 200 && pixels[40 * side + 7] < 10)
  }
}
#endif
