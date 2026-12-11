#if canImport(SwiftUI)
import Testing
import Bloom
import BloomTheme
@testable import BloomUI

/// ColorPresets.bloom's API: the theme's own lists, a persisted name as the token `.colorPreset(…)` takes, a picker's label and a
/// seed colour read from text.
@Suite struct ColorPresetsTests {
  @Test func everyPresetNameIsAToken() {
    let names = colorPresets()
    #expect(names.first == "teal" && names.contains("forest-fire") && names.contains("gemies"))
    #expect(names.count == AppColorName.allCases.count)
    for name in names { #expect(namedColorPreset(name)?.rawValue == name, "\(name)") }
    #expect(namedColorPreset("no-such-preset") == nil)
  }

  @Test func gatedListsAreTheThemes() {
    #expect(handleColorPresets() == ["oxy", "faircoin", "gemies"])
    #expect(premiumColorPresets() == ["mono"])
    let free = colorPresets().filter { !premiumColorPresets().contains($0) && !handleColorPresets().contains($0) }
    #expect(free == BloomThemeData.freeColorNames.map(\.rawValue))
  }

  @Test func labelsAsAPickerSaysThem() {
    #expect(colorPresetLabel("blue") == "Blue")
    #expect(colorPresetLabel("gray") == "Slate")
    #expect(colorPresetLabel("amethyst-current") == "Amethyst + Ochre + Emerald")
    #expect(colorPresetLabel("new-preset") == "New Preset")
  }

  @Test func seedColorsFromText() {
    #expect(seedColor(" #1A2B3C ") == "#1a2b3c")
    #expect(seedColor("abc") == "#aabbcc")
    #expect(seedColor("#abcd") == nil && seedColor("zzzzzz") == nil && seedColor("") == nil)
  }
}
#endif
