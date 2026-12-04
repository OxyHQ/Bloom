#if canImport(SwiftUI)
import Foundation
import Testing
@testable import BloomUI

@Suite struct ColorParameterTests {
  @Test func islandInkAndLiteralColoursPaintTheSameAsTheirSource() throws {
    let palette = BloomPalette(scheme: .dark) { _ in BloomRGBA(red: 0, green: 1, blue: 0) }
    let ink = try JSONDecoder().decode(BloomColor.self, from: Data(#""muted/25""#.utf8))
    #expect(palette.resolved(ink) == BloomRGBA(red: 0, green: 1, blue: 0, alpha: 0.25))
    let input = ##"{"scale":"color","name":"pin","key":"@4","value":"#F008"}"##
    let custom = try JSONDecoder().decode(BloomColor.self, from: Data(input.utf8))
    #expect(palette.resolved(custom) == palette.resolved(BloomColor(hex: "#ff000088")))
    #expect(palette.resolved(custom.opacity(0.5)).alpha == 136 / 255.0 / 2)
    #expect(palette.resolved(BloomColor(red: 1, green: 0, blue: 0, opacity: 0.533)) == palette.resolved(custom))
    #expect(palette.resolved(BloomColor(hex: "bad")).alpha == 0)
    let encoded = try JSONEncoder().encode(custom.opacity(0.5))
    #expect(palette.resolved(try JSONDecoder().decode(BloomColor.self, from: encoded)) == palette.resolved(custom.opacity(0.5)))
  }
}
#endif
