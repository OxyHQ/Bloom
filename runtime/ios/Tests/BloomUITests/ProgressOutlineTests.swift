// `ProgressOutline` on SwiftUI: the outline from the top centre clockwise (1 in and 15 round for the kit's 2 wide line in a 16 round
// box), its modifiers, and what it paints at a share: the top edge right of the centre, not left of it.
#if canImport(SwiftUI)
import CoreGraphics
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct ProgressOutlineTests {
  /// Two rectangles the same to a hundredth of a point (an arc's ends are computed, not exact).
  private func same(_ a: CGRect, _ b: CGRect) -> Bool {
    abs(a.minX - b.minX) < 0.01 && abs(a.minY - b.minY) < 0.01 && abs(a.width - b.width) < 0.01 && abs(a.height - b.height) < 0.01
  }

  @Test func theOutlineStartsAtTheTopCentreInsideTheBox() {
    let path = ProgressOutlineShape(inset: 1, radius: 15).path(in: CGRect(x: 0, y: 0, width: 300, height: 164))
    #expect(same(path.boundingRect, CGRect(x: 1, y: 1, width: 298, height: 162)), "\(path.boundingRect)")
    var start: CGPoint?
    path.forEach { element in
      if start == nil, case .move(let to) = element { start = to }
    }
    #expect(start == CGPoint(x: 150, y: 1))
    // Corners larger than the box allows stay inside it.
    let small = ProgressOutlineShape(inset: 1, radius: 15).path(in: CGRect(x: 0, y: 0, width: 20, height: 10))
    #expect(same(small.boundingRect, CGRect(x: 1, y: 1, width: 18, height: 8)), "\(small.boundingRect)")
  }

  @Test func itsModifiers() {
    #expect(ProgressOutline(42, 100).stroke == 2)
    #expect(ProgressOutline(42, 100).corner == 16)
    #expect(ProgressOutline(1).thickness(.xxs).stroke == 2)
    #expect(ProgressOutline(1).thickness("3").stroke == 3)
    #expect(ProgressOutline(1).cornerRadius(.xl).corner == 20)
    #expect(ProgressOutline(1).cornerRadius(.infinite).corner == 9999)
  }

  @Test func aShareRunsClockwiseFromTheTopCentre() throws {
    let side = (width: 100, height: 60)
    let view = ProgressOutline(0.1).tint(BloomColor(hex: "#FFFFFF"))
      .frame(width: CGFloat(side.width), height: CGFloat(side.height))
      .background(SwiftUI.Color.black)
      .transaction { $0.animation = nil }
    let renderer = ImageRenderer(content: view)
    renderer.scale = 1
    let image = try #require(renderer.cgImage)
    var pixels = [UInt8](repeating: 0, count: side.width * side.height)
    try pixels.withUnsafeMutableBytes { bytes in
      let context = try #require(CGContext(data: bytes.baseAddress, width: side.width, height: side.height,
        bitsPerComponent: 8, bytesPerRow: side.width, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: side.width, height: side.height))
    }
    // A tenth of a 100 × 60 outline (about 30) from the top centre reaches past 60 on the top edge, never left of 50, and leaves the
    // bottom edge bare. The image's top is the bitmap's first row or its last, whichever the platform writes first.
    let rows = [0, side.height - 1]
    let lit = { (row: Int, x: Int) in pixels[row * side.width + x] > 128 }
    let top = try #require(rows.first { lit($0, 55) })
    let bottom = rows.first { $0 != top }!
    #expect(lit(top, 70))
    #expect(!lit(top, 40) && !lit(top, 20))
    #expect(!lit(bottom, 55) && !lit(bottom, 40))
  }
}
#endif
