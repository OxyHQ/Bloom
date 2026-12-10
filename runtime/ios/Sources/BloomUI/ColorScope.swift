// `.colorPreset(…)`, `.seed(…)`, `.secondarySeed(…)`, `.tertiarySeed(…)`, `.colorVariant(…)`, `.contrast(…)` and `.colorScope(…)`: the view and what is inside it drawn in a colour
// recipe and a scheme of its own, the rest of the theme kept (`ColorScope` of the Android runtime, `BloomColorScope` of the React kit). The emitter writes them as one
// `.bloomColorScope(…)`. A scope that names a preset leaves the recipe of the one around it behind; one that names none keeps it and tunes it with what it says (a seed
// given over its preset, an accent, a variant, a contrast). No scheme is the scheme in scope (the device's at the app's root).
#if canImport(SwiftUI)
import SwiftUI
import BloomTheme

/// The colour recipe in scope: what `BloomThemeProvider` and `bloomColorScope` publish, and a scope inside them tunes.
public struct BloomRecipe: Sendable, Hashable {
  public var preset: AppColorName
  public var seed: String?
  public var secondarySeed: String?
  public var tertiarySeed: String?
  public var variant: SchemeVariant?
  public var contrast: Double?

  public init(
    preset: AppColorName = .oxy, seed: String? = nil, secondarySeed: String? = nil, tertiarySeed: String? = nil,
    variant: SchemeVariant? = nil, contrast: Double? = nil
  ) {
    self.preset = preset
    self.seed = seed
    self.secondarySeed = secondarySeed
    self.tertiarySeed = tertiarySeed
    self.variant = variant
    self.contrast = contrast
  }

  /// The theme of the recipe in a scheme, as the engine solves it: a seed's, or a preset's own. A preset that is only tuned (a variant, a contrast) is its seed's recipe
  /// (its hex, variant and accents), so a preset whose tokens are authored by hand takes the engine's roles there; with only accents the preset takes them
  /// (`ExplicitAccents`), as the DOM and Android do.
  func theme(mode: ColorMode) -> BloomTheme {
    var seed = self.seed
    var variant = self.variant
    var secondary = secondarySeed
    var tertiary = tertiarySeed
    if seed == nil, variant != nil || contrast != nil,
      let own = BloomThemeData.colorPresetRegistry.first(where: { $0.name == preset })
    {
      seed = own.hex
      variant = variant ?? own.variant
      secondary = secondary ?? own.secondaryHex
      tertiary = tertiary ?? own.tertiaryHex
    }
    if let seed {
      return BloomTheme.fromSeed(
        seed, mode: mode, variant: variant, contrastLevel: contrast,
        accents: SeedAccents(secondarySeed: secondary, tertiarySeed: tertiary))
    }
    let accents = secondary != nil || tertiary != nil ? ExplicitAccents(secondaryHex: secondary, tertiaryHex: tertiary) : nil
    return BloomTheme.resolve(preset: preset, mode: mode, accents: accents)
  }
}

struct RecipeKey: EnvironmentKey {
  static let defaultValue = BloomRecipe()
}

extension EnvironmentValues {
  /// The colour recipe in scope (`BloomThemeProvider` and `bloomColorScope` set it).
  public var bloomRecipe: BloomRecipe {
    get { self[RecipeKey.self] }
    set { self[RecipeKey.self] = newValue }
  }
}

struct BloomColorScope<Content: View>: View {
  let preset: Tokens.ColorPreset?
  let seed: String?
  let secondarySeed: String?
  let tertiarySeed: String?
  let variant: Tokens.ColorVariant?
  let contrast: Double?
  let scheme: Tokens.ColorScopeMode?
  let content: Content
  @Environment(\.bloomRecipe) private var inherited
  @Environment(\.colorScheme) private var current

  var recipe: BloomRecipe {
    var recipe = preset.flatMap { AppColorName(rawValue: $0.rawValue) }.map { BloomRecipe(preset: $0) } ?? inherited
    if let seed { recipe.seed = seed }
    if let secondarySeed { recipe.secondarySeed = secondarySeed }
    if let tertiarySeed { recipe.tertiarySeed = tertiarySeed }
    if let variant, let engine = SchemeVariant(rawValue: variant.rawValue) { recipe.variant = engine }
    if let contrast { recipe.contrast = contrast }
    return recipe
  }

  var body: some View {
    let recipe = self.recipe
    let mode: SwiftUI.ColorScheme = switch scheme {
    case .light: .light
    case .dark: .dark
    case nil: current
    }
    let palette = PaletteCache.shared.palette(recipe: recipe, mode: mode == .dark ? .dark : .light)
    content
      .environment(\.bloomRecipe, recipe)
      .environment(\.bloomPalette, palette)
      .environment(\.colorScheme, mode)
  }
}

extension View {
  /// The view and what is inside it in a colour recipe and a scheme of its own.
  public func bloomColorScope(
    preset: Tokens.ColorPreset? = nil, seed: String? = nil, secondarySeed: String? = nil, tertiarySeed: String? = nil,
    variant: Tokens.ColorVariant? = nil, contrast: Double? = nil, scheme: Tokens.ColorScopeMode? = nil
  ) -> some View {
    BloomColorScope(
      preset: preset, seed: seed, secondarySeed: secondarySeed, tertiarySeed: tertiarySeed, variant: variant,
      contrast: contrast, scheme: scheme, content: self)
  }
}
#endif
