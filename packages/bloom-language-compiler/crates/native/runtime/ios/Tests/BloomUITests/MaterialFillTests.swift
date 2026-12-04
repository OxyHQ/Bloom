#if canImport(SwiftUI)
import Testing
import SwiftUI
@testable import BloomUI

@Test func glassFallbackCompositesTintOnTheCurrentTheme() {
  for scheme in [SwiftUI.ColorScheme.light, .dark] {
    let base = scheme == .light ? 1.0 : 0.0
    let palette = BloomPalette(scheme: scheme) { key in
      if key == "card" { return BloomRGBA(red: base, green: base, blue: base) }
      return BloomRGBA(red: 1, green: 0, blue: 0, alpha: 0.5)
    }
    let glass = BloomMaterial.glass(.regular, tint: .primary, opacity: 0.5)
    let color = glass.solidGlassColor(in: palette)
    #expect(color.alpha == 1)
    #expect(color.green == base * 0.75)
    #expect(color.red == 0.25 + base * 0.75)
    #expect(BloomMaterial.glass(.clear).solidGlassColor(in: palette) == palette.rgba(.card))
  }
}
#endif
