// Native glass uses the system Lens on iOS and macOS 26+. Older systems and
// reduced transparency use an opaque theme colour for the same geometry.
#if canImport(SwiftUI)
import SwiftUI

/// The one glass (ADR 0015: there is no clear glass).
/// `regular`: a bar's island, a control; `overlay`: a floating panel's glass (a sheet, a popover), the same glass under a more opaque veil.
public enum BloomGlassKind: Sendable, Equatable { case regular, overlay }

/// What a surface is made of.
public enum BloomMaterial: Sendable, Equatable {
  /// Liquid Glass: `tint` a colour role at `opacity` (the spec's `glassOpacity`).
  case glass(BloomGlassKind = .regular, tint: Tokens.Color? = nil, opacity: Double? = nil, interactive: Bool = false)
  /// Regular glass tinted with a tone's role at the tinted veil (`buttonStyle(.glassProminent)`, a solid Button).
  case glassProminent(Tokens.Color = .primary)
  /// Regular glass veiled in a colour that is no plain role (a subtle Button's soft tint, `.colors`, `.inverted()`), at the tinted veil;
  /// a see-through colour is laid over the card first, as the web's `resolveSurfaceFill` and Android's `compositeOver(card)`.
  case tinted(BloomColor)
  /// Bloom's opaque paint of a role.
  case solid(Tokens.Color)
  /// Bloom's opaque paint of a theme colour that is no role (`primarySubtle`).
  case fill(themeKey: String)
  /// Nothing behind the content.
  case flat
}

/// The spec's glass tokens (`spec/language.json` `glass`, `glassOpacity`): what the fallback
/// paints. Generated values are read from `Tokens`; these name which of them a material uses.
enum MaterialTokens {
  /// A tint's default opacity on glass (`glassOpacity.subtle` … `strong`).
  static func opacity(_ token: Tokens.GlassOpacity) -> Double { token.value }
  /// An opaque fill drawn on a floating surface (`SURFACE_TINT_OPACITY`, src/surface/shared.ts).
  static let floatingTint = 0.72
  /// A solid control on untinted glass (`CONTROL_FILL_OPACITY`, platform/lens-glass.ts).
  static let controlFill = 0.8
  /// The press: fill mixed 8% toward black (`shared.ts:462`), 100 ms `inOutQuad`.
  static let pressMix = 0.08
  static let press = Animation.timingCurve(0.455, 0.03, 0.515, 0.955, duration: 0.1)
}

struct MaterialPaint<S: Shape>: ViewModifier {
  let material: BloomMaterial
  let shape: S
  let pressed: Bool
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
  @Environment(\.colorSchemeContrast) private var contrast
  @Environment(\.colorScheme) private var colorScheme

  func body(content: Content) -> some View {
    switch material {
    case .flat:
      content
    case .solid(let role):
      content.background { shape.fill(fill(palette.rgba(role))) }
    case .fill(let key):
      content.background { shape.fill(fill(palette.rgba(key))) }
    case .glass, .glassProminent, .tinted:
      if #available(iOS 26.0, macOS 26.0, *) {
        let opaque = reduceTransparency || contrast == .increased
        // The system deforms the decorated view under a held press. The complete face
        // owns that transform, including its label, user tint and rounded silhouette.
        content
          .background { if opaque { solidGlass } }
          .glassEffect(opaque ? .identity : systemGlass, in: shape)
      } else {
        content.background { solidGlass }
      }
    }
  }

  private func fill(_ base: BloomRGBA) -> SwiftUI.Color {
    return pressed ? base.mixed(with: BloomRGBA(red: 0, green: 0, blue: 0), MaterialTokens.pressMix).color : base.color
  }

  @available(iOS 26.0, macOS 26.0, *)
  private var systemGlass: Glass {
    switch material {
    case .glass(let kind, let tint, let opacity, let interactive):
      // Bloom's one glass (spec.glass, ADR 0015): regular and veiled, never clear; untinted, the theme's background moved the scheme's
      // step toward its foreground at the scheme's veil (a floating panel's, the background at the overlay's); tinted, its colour at its
      // opacity, the tinted veil by default.
      let step = colorScheme == .dark ? GlassTokens.stepDark : GlassTokens.stepLight
      let veil = tint.map { BloomColor($0).opacity(opacity ?? GlassTokens.tintedVeil) }
        ?? (kind == .overlay
          ? BloomColor(.background).opacity(colorScheme == .dark ? GlassTokens.overlayVeilDark : GlassTokens.overlayVeilLight)
          : BloomColor(mix: BloomColor(.background), with: BloomColor(.foreground), by: step)
            .opacity(colorScheme == .dark ? GlassTokens.veilDark : GlassTokens.veilLight))
      return Glass.regular.tint(palette.color(veil)).interactive(interactive)
    case .glassProminent(let role):
      return Glass.regular.tint(palette.color(BloomColor(role).opacity(GlassTokens.tintedVeil))).interactive(true)
    case .tinted(let color):
      var veil = BloomMaterial.opaque(color, in: palette)
      veil.alpha = GlassTokens.tintedVeil
      return Glass.regular.tint(veil.color).interactive(true)
    default:
      return .regular
    }
  }

  private var solidGlass: some View {
    shape.fill(fill(material.solidGlassColor(in: palette)))
      .overlay {
        if contrast == .increased { shape.stroke(palette.color(.foreground), lineWidth: 1) }
      }
  }

}

extension BloomMaterial {
  /// `color` made opaque: a see-through colour laid over the card.
  static func opaque(_ color: BloomColor, in palette: BloomPalette) -> BloomRGBA {
    let c = palette.resolved(color)
    var card = palette.rgba(.card)
    card.alpha = 1
    return card.mixed(with: BloomRGBA(red: c.red, green: c.green, blue: c.blue), c.alpha)
  }

  /// A single theme-derived opaque paint when the system material is unavailable.
  func solidGlassColor(in palette: BloomPalette) -> BloomRGBA {
    var base = palette.rgba(.card)
    base.alpha = 1
    let tint: BloomRGBA
    let strength: Double
    switch self {
    case .glass(_, let role?, let opacity, _):
      tint = palette.rgba(role)
      strength = opacity ?? MaterialTokens.opacity(.subtle)
    case .glassProminent(let role):
      tint = palette.rgba(role)
      strength = MaterialTokens.controlFill
    case .tinted(let color):
      tint = BloomMaterial.opaque(color, in: palette)
      strength = MaterialTokens.controlFill
    default:
      return base
    }
    let amount = min(1, max(0, strength * tint.alpha))
    return BloomRGBA(red: base.red + (tint.red - base.red) * amount,
      green: base.green + (tint.green - base.green) * amount, blue: base.blue + (tint.blue - base.blue) * amount)
  }
}

extension View {
  /// Draws `material` behind the view, in `shape`.
  public func bloomMaterial<S: Shape>(_ material: BloomMaterial, in shape: S) -> some View {
    modifier(MaterialPaint(material: material, shape: shape, pressed: false))
  }
}

/// Bloom's `Surface`: content on a material.
public struct BloomSurface<S: Shape, Content: View>: View {
  let material: BloomMaterial
  let shape: S
  let content: Content

  public init(_ material: BloomMaterial, in shape: S, @ViewBuilder content: () -> Content) {
    self.material = material
    self.shape = shape
    self.content = content()
  }

  public var body: some View {
    content.bloomMaterial(material, in: shape)
  }
}

/// A press on a material: its paint while pressed, its haptic, and the action. Glass presses
/// are the system's interactive glass on iOS 26 (its own bounce and stretch); a solid or flat
/// material's press is Bloom's paint change (no scale: Button.tsx), with `motion.press`.
struct PressStyle<S: Shape>: ButtonStyle {
  let material: BloomMaterial
  let shape: S
  let pressedOpacity: Double?
  /// A theme colour painted in the shape while pressed (an engagement action's tone tint).
  let pressedFill: String?
  /// Bloom's state layer (`StateLayer`): a flat press on a view of the app's.
  var stateLayer = false
  /// A press inside this one is held (`BloomPressScope`): the press is that control's, and this one does not look pressed.
  var innerHeld = false
  @Environment(\.bloomPalette) private var palette

  func makeBody(configuration: Configuration) -> some View {
    let pressed = configuration.isPressed && !innerHeld
    configuration.label
      .modifier(MaterialPaint(material: material, shape: shape, pressed: pressed))
      .background {
        if let pressedFill, pressed { shape.fill(palette.color(pressedFill)) }
      }
      .modifier(StateLayer(on: stateLayer, pressed: pressed, shape: shape))
      .opacity(pressed ? (pressedOpacity ?? 1) : 1)
      .contentShape(shape)
      .animation(MaterialTokens.press, value: pressed)
      .modifier(BloomReportPress(pressed: configuration.isPressed))
  }
}

/// Bloom's interaction states on SwiftUI (`docs/interaction-states.mdx`), the web's `--wash` and `--wash-pressed`: a layer of the text
/// colour in scope behind the view's content, in its shape, at `GlassTokens.washAlpha` while an iPad's pointer is over it and
/// `GlassTokens.washPressedAlpha` while it is pressed, eased on the `fade` and `press` motions. Never a shadow; the keyboard's focus is
/// the system's.
struct StateLayer<S: Shape>: ViewModifier {
  let on: Bool
  let pressed: Bool
  let shape: S
  @State private var hovered = false
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  /// The `fade` motion (`spec.motion.fade`), the web's `--motion-fade`; a press eases on the press's own (`MaterialTokens.press`).
  private static var fade: Animation {
    let (duration, c) = Tokens.Motion.fade.timing
    return .timingCurve(c[0], c[1], c[2], c[3], duration: duration / 1000)
  }

  func body(content: Content) -> some View {
    if on {
      let alpha = pressed ? GlassTokens.washPressedAlpha : (hovered ? GlassTokens.washAlpha : 0)
      content
        .background { shape.fill(palette.color(BloomColor(.foreground)).opacity(alpha)) }
        .onHover { inside in hovered = inside }
        .animation(reduceMotion ? nil : Self.fade, value: hovered)
    } else {
      content
    }
  }
}

extension View {
  /// The view as a press on `material`: drawn on it, its press paint, `haptic` on each press.
  public func bloomPress<S: Shape>(
    _ material: BloomMaterial, in shape: S, haptic: BloomHaptic? = nil, pressedOpacity: Double? = nil,
    pressedFill: String? = nil, stateLayer: Bool = false, action: @escaping @MainActor () -> Void
  ) -> some View {
    PressHost(
      material: material, shape: shape, haptic: haptic, pressedOpacity: pressedOpacity, pressedFill: pressedFill,
      stateLayer: stateLayer, action: action, label: self)
  }
}

struct PressHost<S: Shape, Label: View>: View {
  let material: BloomMaterial
  let shape: S
  let haptic: BloomHaptic?
  let pressedOpacity: Double?
  let pressedFill: String?
  var stateLayer = false
  let action: @MainActor () -> Void
  let label: Label
  @State private var presses = 0

  @Environment(\.bloomMenuLabel) private var menuLabel

  var body: some View {
    if menuLabel {
      // The native Menu owns this hit target and VoiceOver element. Keep the Button's face.
      label.bloomMaterial(material, in: shape).contentShape(shape)
    } else {
      // The label's presses are inside this one (`BloomPressScope`): while one is held, this press draws no pressed look.
      BloomPressScopeHost(label: label) { inner, innerHeld in
        SwiftUI.Button(action: {
          presses += 1
          action()
        }) {
          inner
        }
        .buttonStyle(
          PressStyle(
            material: material, shape: shape, pressedOpacity: pressedOpacity, pressedFill: pressedFill, stateLayer: stateLayer,
            innerHeld: innerHeld))
        .bloomHaptic(haptic, trigger: presses)
      }
      .bloomControlFrame()
    }
  }
}
#endif
