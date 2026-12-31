#if canImport(SwiftUI)
import Foundation
import Testing
@testable import BloomUI

@Suite struct ColorParameterTests {
  @Test func clearInkNeverRequiresAPaletteEntry() {
    let absent = BloomPalette.unresolved
    let clear = BloomRGBA(red: 0, green: 0, blue: 0, alpha: 0)
    #expect(absent.resolved(.clear) == clear)
    #expect(absent.resolved(.transparent) == clear)
    let tint = BloomColor(hex: "#336699")
    let wash = absent.resolved(BloomColor(mix: .clear, with: tint, by: 0.5))
    #expect(wash == absent.resolved(tint.opacity(0.5)))
  }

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

  @Test func aMixIsResolvedInTheThemeThatPaintsIt() throws {
    let light = BloomPalette(scheme: .light) { _ in BloomRGBA(red: 0, green: 0, blue: 0) }
    let dark = BloomPalette(scheme: .dark) { _ in BloomRGBA(red: 1, green: 1, blue: 1) }
    let blue = BloomColor(hex: "#0000ff")
    let badge = BloomColor(mix: .muted, with: blue, by: 0.25)
    // The role is the theme's, so the same mix follows the scheme; the share is of the second colour.
    #expect(light.resolved(badge) == BloomRGBA(red: 0, green: 0, blue: 0.25))
    #expect(dark.resolved(badge) == BloomRGBA(red: 0.75, green: 0.75, blue: 1))
    #expect(light.resolved(BloomColor(mix: .muted, with: blue, by: 0)) == light.resolved(.muted))
    #expect(light.resolved(BloomColor(mix: .muted, with: blue, by: 1)) == light.resolved(blue))
    // Out of range and NaN are clamped, as the web's runtime does.
    #expect(light.resolved(BloomColor(mix: .muted, with: blue, by: 7)) == light.resolved(blue))
    #expect(light.resolved(BloomColor(mix: .muted, with: blue, by: .nan)) == light.resolved(.muted))
    // A mix is a colour: it nests, and takes an opacity.
    let nested = BloomColor(mix: badge, with: .foreground, by: 0.5)
    #expect(dark.resolved(nested) == BloomRGBA(red: 0.875, green: 0.875, blue: 1))
    #expect(light.resolved(badge.opacity(0.5)).alpha == 0.5)
    // A see-through colour weighs by its alpha: half of a clear colour is not half-black.
    let clear = BloomColor(hex: "#00000000")
    #expect(light.resolved(BloomColor(mix: clear, with: BloomColor(hex: "#ff0000"), by: 0.5)) == BloomRGBA(red: 1, green: 0, blue: 0, alpha: 0.5))
    #expect(BloomColor(mix: .muted, with: blue, by: 0.25) == badge)
    #expect(BloomColor(mix: .muted, with: blue, by: 0.5) != badge)
  }

  @Test func aPairIsChosenByTheSchemeThatPaintsIt() throws {
    let light = BloomPalette(scheme: .light) { _ in BloomRGBA(red: 0, green: 0, blue: 0) }
    let dark = BloomPalette(scheme: .dark) { _ in BloomRGBA(red: 1, green: 1, blue: 1) }
    let gold = BloomColor(light: BloomColor(hex: "#9b6b00"), dark: BloomColor(hex: "#e5b544"))
    #expect(light.resolved(gold) == light.resolved(BloomColor(hex: "#9b6b00")))
    #expect(dark.resolved(gold) == dark.resolved(BloomColor(hex: "#e5b544")))
    // A pair is a colour: either side may be a role or a mix, and it takes an opacity.
    let adaptive = BloomColor(light: .foreground, dark: BloomColor(mix: .muted, with: BloomColor(hex: "#0000ff"), by: 0.25))
    #expect(light.resolved(adaptive) == BloomRGBA(red: 0, green: 0, blue: 0))
    #expect(dark.resolved(adaptive) == BloomRGBA(red: 0.75, green: 0.75, blue: 1))
    #expect(light.resolved(gold.opacity(0.5)).alpha == 0.5)
    #expect(BloomColor(light: .foreground, dark: .muted) == BloomColor(light: .foreground, dark: .muted))
    #expect(BloomColor(light: .foreground, dark: .muted) != BloomColor(light: .muted, dark: .foreground))
  }

  /// A `ColorRole` value (BloomUI's `chartColorRole(n)`, which ChartCards' swatches fill with) paints a `Shape` as its literal does: the
  /// iOS apps job failed on `Shape("square").fill(chartColorRole(hue))` (2026-12-17).
  @MainActor @Test func aShapeTakesAColourRoleValue() {
    let role: Tokens.ColorRole = .chart3
    #expect(BloomShape("square").fill(role).paint == BloomColor(stringLiteral: "chart3"))
    #expect(BloomShape("square").fill(role).paint == BloomShape("square").fill("chart3").paint)
    let ringed = BloomShape("circle").stroke(role, .thick)
    #expect(ringed.border == BloomColor(stringLiteral: "chart3"))
    #expect(ringed.borderWidth == CGFloat(Tokens.BorderWidth.thick.value ?? 1))
  }
}
#endif