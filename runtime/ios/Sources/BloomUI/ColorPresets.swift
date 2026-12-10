// Bloom (theme): ColorPresets.bloom's public API, the colour presets by name, for an app that lets a person choose one (a Deck
// panel's base colour, an account's colour). In BloomUI, not Bloom: `namedColorPreset` answers the `Tokens.ColorPreset` that
// `.colorPreset(…)` takes. The lists are the theme's own (`BloomThemeData`'s, generated from the registry with the palettes, as
// Android's `BloomPresets`), in the registry's order, so a preset added or gated there is added or gated here.
import Bloom
import BloomTheme
import Foundation

/// Every preset's persisted name (`blue`, `forest-fire`), in the registry's order (`APP_COLOR_NAMES`).
public func colorPresets() -> [String] { AppColorName.allCases.map(\.rawValue) }

/// The presets only the account whose handle is their name may wear (`oxy` is @oxy's): `HANDLE_COLOR_NAMES`.
public func handleColorPresets() -> [String] { BloomThemeData.handleColorNames.map(\.rawValue) }

/// The presets sold with a subscription: `PREMIUM_COLOR_NAMES`.
public func premiumColorPresets() -> [String] { BloomThemeData.premiumColorNames.map(\.rawValue) }

/// The presets whose name as people read it is not their capitalised id (ColorPresets.bloom's `COLOR_PRESET_DISPLAY_NAMES`).
private let bloomColorPresetDisplayNames: [String: String] = [
  "faircoin": "FairCoin",
  "gray": "Slate",
  "mono": "Monochrome",
  "grove": "Grove + Marigold",
  "ember": "Terracotta + Saffron",
  "merlot": "Oxblood + Coral",
  "cobalt": "Cobalt + Signal Yellow",
  "jade": "Jade + Tangerine",
  "pine": "Pine + Rose",
  "olive": "Olive + Lilac",
  "lagoon": "Teal + Coral",
  "navy": "Navy + Apricot",
  "azure": "Sky + Vermilion",
  "violet": "Violet + Lime",
  "lavender": "Lavender + Brass",
  "plum": "Plum + Aqua",
  "cherry": "Cherry + Powder Blue",
  "chocolate": "Chocolate + Cyan",
  "graphite": "Graphite + Acid",
  "forest-fire": "Forest + Crimson + Marigold",
  "malachite-rush": "Malachite + Copper + Cobalt",
  "moss-voltage": "Moss + Petrol + Electric Purple",
  "viridian-orbit": "Viridian + Purple + Safety Orange",
  "acid-canopy": "Acid Canopy + Cobalt + Magenta",
  "pacific-flare": "Pacific + Ochre + Blue Violet",
  "reef-pulse": "Reef + Burnt Orange + Raspberry",
  "electric-tide": "Electric Blue + Violet + Acid Lime",
  "arctic-signal": "Arctic Cyan + Navy + Fuchsia",
  "ultramarine-gold": "Ultramarine + Rust + Gold",
  "midnight-citrus": "Midnight Indigo + Teal + Citrus",
  "persimmon-wave": "Persimmon + Marine + Sun Yellow",
  "solar-flux": "Solar Orange + Magenta + Deep Cyan",
  "paprika-current": "Paprika + Olive + Turquoise",
  "crimson-spark": "Crimson + Teal + Electric Lime",
  "flamenco-sun": "Flamenco Red + Emerald + Sunbeam",
  "saffron-depth": "Saffron + Aubergine + Royal Blue",
  "clay-current": "Clay + Gold + Fuchsia",
  "bronze-neon": "Bronze + Emerald + Neon Berry",
  "copper-field": "Copper + Emerald + Royal Blue",
  "umber-signal": "Umber + Ocean Cyan + Signal Gold",
  "amethyst-current": "Amethyst + Ochre + Emerald",
  "ruby-current": "Ruby + Violet + Turquoise",
  "orchid-flare": "Orchid + Burnt Orange + Cyan",
  "garnet-acid": "Garnet + Indigo + Acid Lime",
  "indigo-ember": "Indigo + Ember + Turquoise",
  "raspberry-gold": "Raspberry + Antique Gold + Cobalt",
  "ink-orange": "Ink + Purple + Safety Orange",
  "charcoal-lime": "Charcoal + Cobalt + Electric Lime",
  "pewter-current": "Pewter + Purple + Turquoise",
]

/// A preset's name as people read it, for a picker's rows (`blue` is "Blue", `amethyst-current` "Amethyst + Ochre + Emerald"):
/// the app's own word where its catalogs have one (`colorPreset.<name>`), else the registry's name, in English.
public func colorPresetLabel(_ name: String) -> String {
  let english =
    bloomColorPresetDisplayNames[name]
    ?? name.components(separatedBy: "-").map { word in word.prefix(1).uppercased() + word.dropFirst() }.joined(separator: " ")
  return String.localized("colorPreset.\(name)", defaultValue: english)
}

/// The preset a persisted name stands for, or none when no preset has it (the view then inherits the colour around it).
public func namedColorPreset(_ name: String) -> Tokens.ColorPreset? { Tokens.ColorPreset(rawValue: name) }

/// A colour given as text (a merchant's brand colour, a colour a person typed) as `.seed(…)` takes it: `#rrggbb` in lower case,
/// from `#rrggbb`, `#rgb` or either without its `#` (surrounding spaces ignored). None for anything else.
public func seedColor(_ text: String) -> String? {
  let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  let digits = Array(trimmed.hasPrefix("#") ? trimmed.dropFirst() : Substring(trimmed))
  let alphabet = Set("0123456789abcdef")
  guard digits.allSatisfy({ alphabet.contains($0) }) else { return nil }
  if digits.count == 6 { return "#\(String(digits))" }
  if digits.count == 3 { return "#\(digits[0])\(digits[0])\(digits[1])\(digits[1])\(digits[2])\(digits[2])" }
  return nil
}
