#if canImport(SwiftUI)
import SwiftUI
import Testing
import Bloom
import BloomTheme
@testable import BloomUI

/// The colour recipe of `.colorPreset`, `.seed`, `.colorVariant`, `.contrast` and the accents, as the DOM and Android solve it.
@Suite struct ColorScopeTests {
  @Test func nestedSurfacesKeepTheirBackingAndReadableInk() {
    for mode in [ColorMode.light, .dark] {
      var palette = BloomPalette(theme: BloomRecipe(preset: .blue).theme(mode: mode))
      #expect(palette.rgba(.surfaceFill) == palette.rgba(.background))
      for _ in 0..<5 {
        let parent = palette.rgba(.surfaceFill)
        let fill = palette.rgba(.raisedFill)
        #expect(fill != parent)
        palette = palette.onSurface(fill)
        #expect(palette.rgba(.surfaceFill) == fill)
        for role in [Tokens.Color.foreground, .muted, .textTertiary] {
          #expect(palette.rgba(role).contrast(with: fill) >= 4.5)
        }
      }
    }
  }

  @Test func aPresetWithNothingToTuneIsThePresetsOwnTheme() {
    let theme = BloomRecipe(preset: .blue).theme(mode: .light)
    #expect(theme.colors.background == BloomTheme.resolve(preset: .blue, mode: .light).colors.background)
  }

  /// The DOM's numbers (`buildThemeFromSeed` against `buildTheme("blue", "dark")`): a contrast level
  /// moves the roles the engine solves (the subtle primary's text, the error family); the primary,
  /// the text and the background are the policy's tones, which no contrast moves.
  @Test func aTunedPresetIsItsSeedsRecipeAndAContrastOfZeroChangesNothing() {
    let preset = BloomTheme.resolve(preset: .blue, mode: .dark)
    let flat = BloomRecipe(preset: .blue, contrast: 0).theme(mode: .dark)
    #expect(flat.colors == preset.colors)
    let high = BloomRecipe(preset: .blue, contrast: 1).theme(mode: .dark)
    #expect(high.colors.primarySubtleForeground == "rgb(231 241 255)")
    #expect(high.colors.destructive == "rgb(255 236 233)")
    #expect(high.colors.negativeForeground == "rgb(0 0 0)")
    #expect(high.colors.primary == preset.colors.primary && high.colors.text == preset.colors.text)
  }

  @Test func aPinnedAccentChangesTheSecondaryFamily() {
    let rotated = BloomRecipe(preset: .blue, seed: "#1d9bf0").theme(mode: .light)
    let pinned = BloomRecipe(preset: .blue, seed: "#1d9bf0", secondarySeed: "#ffb300").theme(mode: .light)
    #expect(pinned.colors.secondary != rotated.colors.secondary)
    #expect(pinned.colors.primary == rotated.colors.primary)
  }

  @MainActor @Test func theAppearanceKeepsThePersonsChoice() {
    let store = KeyValueStore(name: "appearance-test-\(UUID().uuidString)")
    let appearance = Appearance(store: store)
    #expect(appearance.mode == .system && appearance.scheme == nil)
    appearance.setMode(.dark)
    #expect(appearance.scheme == .dark)
    #expect(Appearance(store: store).mode == .dark)
    appearance.reset()
    #expect(Appearance(store: store).mode == .system)
  }
}
#endif
