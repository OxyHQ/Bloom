// The theme BloomUI paints from: Bloom's resolved theme (BloomTheme, generated from the TS
// source and its engine, byte-identical to the TS goldens), read through the environment.
// No colour is written here: a node names a role (`Tokens.Color.muted`), the role names its
// theme key (generated from the spec's `colors`), and the theme answers.
#if canImport(SwiftUI)
import SwiftUI
import BloomTheme

/// An sRGB colour, as the theme resolves it.
public struct BloomRGBA: Sendable, Hashable {
  public var red: Double, green: Double, blue: Double, alpha: Double
  public init(red: Double, green: Double, blue: Double, alpha: Double = 1) {
    self.red = red; self.green = green; self.blue = blue; self.alpha = alpha
  }
  public var color: SwiftUI.Color { SwiftUI.Color(red: red, green: green, blue: blue, opacity: alpha) }

  var luminance: Double {
    func lin(_ v: Double) -> Double { v <= 0.03928 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
    return 0.2126 * lin(red) + 0.7152 * lin(green) + 0.0722 * lin(blue)
  }

  func contrast(with other: BloomRGBA) -> Double {
    let (a, b) = (luminance, other.luminance)
    return (max(a, b) + 0.05) / (min(a, b) + 0.05)
  }

  /// `self` mixed toward `b` by `amount` (0…1) in sRGB as CSS's `color-mix(in srgb, …)` does:
  /// each channel weighted by its alpha, so a see-through colour does not drag the mix to black.
  public func blended(with b: BloomRGBA, by amount: Double) -> BloomRGBA {
    let alpha = self.alpha * (1 - amount) + b.alpha * amount
    guard alpha > 0 else { return BloomRGBA(red: 0, green: 0, blue: 0, alpha: 0) }
    let wa = self.alpha * (1 - amount), wb = b.alpha * amount
    return BloomRGBA(
      red: (red * wa + b.red * wb) / alpha, green: (green * wa + b.green * wb) / alpha,
      blue: (blue * wa + b.blue * wb) / alpha, alpha: alpha)
  }

  /// `a` mixed toward `b` by `amount` (0…1), as `mix()` in the TS paint does.
  public func mixed(with b: BloomRGBA, _ amount: Double) -> BloomRGBA {
    BloomRGBA(
      red: red + (b.red - red) * amount, green: green + (b.green - green) * amount,
      blue: blue + (b.blue - blue) * amount, alpha: alpha + (b.alpha - alpha) * amount)
  }
}

/// The colours of the theme in effect, by `ThemeColors` key (`text`, `textSecondary`,
/// `primary`…), with its scheme: BloomTheme's resolved theme (`BloomPalette(theme:)`). With no
/// provider above, a key draws magenta, visibly, rather than a colour copied by hand.
public struct BloomPalette: Sendable {
  public var scheme: SwiftUI.ColorScheme
  private(set) var backing: BloomRGBA?
  private let lookup: @Sendable (String) -> BloomRGBA?

  public init(scheme: SwiftUI.ColorScheme, lookup: @escaping @Sendable (String) -> BloomRGBA?) {
    self.scheme = scheme
    self.lookup = lookup
  }

  public static let unresolved = BloomPalette(scheme: .light) { _ in nil }

  /// The theme colour `key`.
  public func rgba(_ key: String) -> BloomRGBA {
    // Clear paint has no theme entry and is independent of every preset.
    if key == "transparent" { return BloomRGBA(red: 0, green: 0, blue: 0, alpha: 0) }
    if key == "surfaceFill" { return backing ?? rgba("page") }
    if key == "page" { return lookup(key) ?? rgba("background") }
    if key == "raisedFill" {
      guard let backing else { return rgba("card") }
      let amount = scheme == .dark ? 0.1 : 0.07
      let ink = rgba("text")
      let step = backing.mixed(with: ink, amount)
      return step.contrast(with: ink) >= 4.5 ? step : backing.mixed(with: rgba("background"), 2 * amount)
    }
    return lookup(key) ?? BloomRGBA(red: 1, green: 0, blue: 1)
  }

  /// A surface publishes its actual backing. Keep the palette's quiet ink wherever it is legible.
  func onSurface(_ fill: BloomRGBA?) -> Self {
    guard let fill else { return self }
    var result = self
    var overrides: [String: BloomRGBA] = [:]
    for (role, floor) in [("textSecondary", 7.0), ("textTertiary", 4.5)] {
      guard rgba(role).contrast(with: fill) < 4.5 else { continue }
      var low = 0.0, high = 1.0
      let ink = rgba("text")
      for _ in 0..<12 {
        let mid = (high + low) / 2
        if fill.mixed(with: ink, mid).contrast(with: fill) >= floor { high = mid } else { low = mid }
      }
      overrides[role] = fill.mixed(with: ink, min(high + 1 / 255, 1))
    }
    result = overriding(overrides)
    result.backing = fill
    return result
  }

  /// A role's colour (`Tokens.Color.muted` is `textSecondary`).
  public func rgba(_ role: Tokens.Color) -> BloomRGBA { rgba(role.themeKey ?? "text") }

  public func resolved(_ c: BloomColor) -> BloomRGBA {
    var v: BloomRGBA
    if let pair = c.pair {
      v = resolved(scheme == .dark ? pair.dark : pair.light)
    } else if let mix = c.mix {
      v = resolved(mix.from).blended(with: resolved(mix.to), by: mix.by)
    } else {
      v = c.literal.map { BloomRGBA(red: $0.r / 255, green: $0.g / 255, blue: $0.b / 255, alpha: $0.a) } ?? rgba(c.role)
    }
    if let o = c.opacity { v.alpha *= o }
    return v
  }
  public func color(_ c: BloomColor) -> SwiftUI.Color { resolved(c).color }
  public func color(_ key: String) -> SwiftUI.Color { rgba(key).color }

  public func overriding(_ colors: [String: BloomRGBA]) -> Self {
    guard !colors.isEmpty else { return self }
    var result = BloomPalette(scheme: scheme) { colors[$0] ?? self.lookup($0) }
    result.backing = backing
    return result
  }

}

extension BloomPalette {
  /// The palette of a resolved Bloom theme: every `ThemeColors` field, parsed once.
  public init(theme: BloomTheme) {
    var table: [String: BloomRGBA] = [:]
    for field in ThemeColorField.allCases {
      if let c = parseRgba(theme.colors[field]) {
        table[field.rawValue] = BloomRGBA(red: c.r / 255, green: c.g / 255, blue: c.b / 255, alpha: c.a)
      }
    }
    // The wash over media (`spec.glass.media`): the same in every scheme, no theme colour.
    let canvas = GlassTokens.mediaCanvas
    table["mediaScrim"] = BloomRGBA(red: canvas.red, green: canvas.green, blue: canvas.blue, alpha: GlassTokens.mediaScrimAlpha)
    // The soft wash over content (`spec.glass.wash`): the text colour at its alpha.
    if let text = table["text"] {
      table["wash"] = BloomRGBA(red: text.red, green: text.green, blue: text.blue, alpha: GlassTokens.washAlpha)
    }
    // The nine chart series and their emphasis (`chart1` … `chart9Active`), the web's `--chart-<n>` and `--chart-<n>-active`.
    for (index, pair) in theme.resolvedChartColors.enumerated() {
      if let c = parseRgba(pair.color) {
        table["chart\(index + 1)"] = BloomRGBA(red: c.r / 255, green: c.g / 255, blue: c.b / 255, alpha: c.a)
      }
      if let c = parseRgba(pair.activeColor) {
        table["chart\(index + 1)Active"] = BloomRGBA(red: c.r / 255, green: c.g / 255, blue: c.b / 255, alpha: c.a)
      }
    }
    let resolved = table
    self.init(scheme: theme.isDark ? .dark : .light) { resolved[$0] }
  }
}

/// Bloom's theme for a subtree: a preset (`oxy` by default, as `BloomThemeProvider.tsx`'s
/// `DEFAULT_PRESET`) or a seed colour, in the system's scheme unless one is given.
public struct BloomThemeProvider<Content: View>: View {
  public enum Scheme: Sendable { case system, light, dark }

  let preset: AppColorName
  let seed: String?
  let scheme: Scheme
  let overrides: [String: BloomRGBA]
  let fillsBackground: Bool
  let content: Content
  @Environment(\.colorScheme) private var systemScheme

  public init(preset: AppColorName = .oxy, seed: String? = nil, scheme: Scheme = .system, overrides: [String: BloomRGBA] = [:], fillsBackground: Bool = true, @ViewBuilder content: () -> Content) {
    self.preset = preset
    self.seed = seed
    self.scheme = scheme
    self.overrides = overrides
    self.fillsBackground = fillsBackground
    self.content = content()
  }

  public var body: some View {
    let mode: ColorMode = switch scheme {
    case .light: .light
    case .dark: .dark
    case .system: systemScheme == .dark ? .dark : .light
    }
    let recipe = BloomRecipe(preset: preset, seed: seed)
    let palette = PaletteCache.shared.palette(recipe: recipe, mode: mode).overriding(overrides)
    content
      .environment(\.bloomRecipe, recipe)
      .environment(\.bloomPalette, palette)
      .background(fillsBackground ? palette.color(.background) : .clear)
      .modifier(BloomWindowInsets())
  }
}

/// Resolved palettes, kept: a preset's is generated constants, a seed's is solved once.
final class PaletteCache: @unchecked Sendable {
  static let shared = PaletteCache()
  private let lock = NSLock()
  private var kept: [String: BloomPalette] = [:]

  func palette(recipe: BloomRecipe, mode: ColorMode) -> BloomPalette {
    let key = "\(recipe)/\(mode.rawValue)"
    lock.lock()
    defer { lock.unlock() }
    if let hit = kept[key] { return hit }
    let palette = BloomPalette(theme: recipe.theme(mode: mode))
    kept[key] = palette
    return palette
  }
}

struct PaletteKey: EnvironmentKey {
  static let defaultValue = BloomPalette.unresolved
}

extension EnvironmentValues {
  /// The theme in effect (`BloomThemeProvider` and `ColorScope` set it).
  public var bloomPalette: BloomPalette {
    get { self[PaletteKey.self] }
    set { self[PaletteKey.self] = newValue }
  }
}
#endif
