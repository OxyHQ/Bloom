// `Toggle`, `Button`, `ProgressView`/`Loading`: Bloom's controls as src/switch, src/button and
// src/loading draw them today on iOS.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

// ---- Toggle ----------------------------------------------------------------------------

/// A switch: track 44 × 26 and thumb 22 (md), inset 2, fully round; on, the accent's solid
/// (`primary` track, `primaryForeground` thumb); off, the lightest mix of `text` over the
/// surface with 3:1 contrast, its thumb the surface (light) or `text` (dark). It moves on React
/// Native's spring (friction 8, tension 60: stiffness 302.6, damping 25) and plays a selection
/// haptic.
public struct Toggle: View {
  @Binding var isOn: Bool
  var title: String? = nil
  var accessibilityTitle: String? = nil
  var side: Tokens.ControlSize = .md
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ isOn: Binding<Bool>) { self._isOn = isOn }

  /// `Toggle("Likes", isOn: $on)`: the title, then the switch, as a row.
  public init(_ title: String, isOn: Binding<Bool>) {
    self._isOn = isOn
    self.title = title
  }

  struct Metrics { let width: CGFloat, height: CGFloat, thumb: CGFloat }
  var metrics: Metrics {
    switch side {
    case .xs: Metrics(width: 30, height: 18, thumb: 14)
    case .sm: Metrics(width: 36, height: 22, thumb: 18)
    case .md: Metrics(width: 44, height: 26, thumb: 22)
    case .lg, .xl: Metrics(width: 52, height: 30, thumb: 26)
    }
  }

  /// React Native's `Animated.spring` from its friction and tension (`fromOrigamiTensionAndFriction`).
  static let spring = Animation.interpolatingSpring(mass: 1, stiffness: (60 - 30) * 3.62 + 194, damping: (8 - 8) * 3 + 25)

  public var body: some View {
    let m = metrics
    let surface = palette.rgba(.card)
    let offTrack = Self.offTrack(text: palette.rgba(.foreground), surface: surface)
    let control = SwiftUI.ZStack(alignment: isOn ? .trailing : .leading) {
      Capsule().fill(isOn ? palette.color(.primary) : offTrack.color)
      Circle()
        .fill(isOn ? palette.color(.onPrimary) : (palette.scheme == .dark ? palette.color(.foreground) : surface.color))
        .frame(width: m.thumb, height: m.thumb)
        .padding(2)
    }
    .frame(width: m.width, height: m.height)
    .animation(reduceMotion ? nil : Self.spring, value: isOn)
    .contentShape(Rectangle().inset(by: -8))
    .onTapGesture { isOn.toggle() }
    .bloomHaptic(.selection, trigger: isOn)
    .accessibilityRepresentation {
      SwiftUI.Toggle(isOn: $isOn) { SwiftUI.Text(verbatim: title ?? accessibilityTitle ?? "") }
        .toggleStyle(.switch)
    }
    return Group {
      if let title {
        SwiftUI.HStack(spacing: 0) {
          Text(title)
          SwiftUI.Spacer(minLength: 12)
          control
        }
      } else {
        control
      }
    }
  }

  /// `text` mixed over the surface, the least that gives 3:1 against it (paint.ts).
  static func offTrack(text: BloomRGBA, surface: BloomRGBA) -> BloomRGBA {
    var amount = 0.0
    while amount < 1 {
      let mixed = surface.mixed(with: text, amount)
      if contrast(mixed, surface) >= 3 { return mixed }
      amount += 0.01
    }
    return text
  }

  static func contrast(_ a: BloomRGBA, _ b: BloomRGBA) -> Double {
    a.contrast(with: b)
  }

  /// `.label("Likes")`: what VoiceOver reads for a switch drawn without its title.
  public func label(_ text: String) -> Toggle { var t = self; t.accessibilityTitle = text; return t }
  public func size(_ size: Tokens.ControlSize) -> Toggle { var t = self; t.side = size; return t }
}

// ---- Button ------------------------------------------------------------------------------

/// A pill: xs 24 / sm 32 / md 36 / lg 44 tall, padding 8 (12 at lg), on Bloom's materials (ADR 0015): `solid` the tone's colour
/// (the accent by default, `primaryForeground` label; a neutral one the card), `subtle` the tone's subtle colour (a neutral one the
/// muted fill), `outline` no fill and the theme's border, `plain` nothing until pressed; `glass` and `glassProminent` the one glass.
public struct Button<Label: View>: View {
  let label: Label
  var action: (@MainActor () -> Void)?
  private var explicitSize: Tokens.ButtonSize?
  private var explicitStyle: Tokens.ButtonStyle?
  @Environment(\.bloomControlSize) private var inheritedSize
  @Environment(\.isInButtonGroup) private var grouped
  @Environment(\.bloomButtonStyle) private var inheritedStyle
  @Environment(\.bloomUsesToolbarSize) private var inToolbar
  /// A toolbar owns the size of its actions. Elsewhere the group supplies the preset.
  var side: Tokens.ButtonSize {
    if inToolbar { return .regular }
    return BloomButtonGroupMetrics.resolvedSize(inheritedSize, grouped: grouped, explicit: explicitSize)
  }
  @Environment(\.bloomInSystemToolbar) private var inSystemBar
  var appearance: Tokens.ButtonStyle {
    // System bars supply their own background. A panel supplies the button style.
    explicitStyle ?? (inSystemBar ? .plain : inheritedStyle)
  }
  private var decorationView: AnyView?
  @Environment(\.bloomSourceDecorationVisible) private var bloomSourceDecorationVisible
  var buttonShape: Tokens.ButtonShape?
  var tone: Tokens.Tone? = nil
  var isLoading = false
  var isDisabled = false
  var isPressed = false
  var accessibilityTitle: String?
  var fixedWidth: CGFloat?
  var fixedHeight: CGFloat?
  var cornerRadius: CGFloat?
  var fillOverride: BloomColor?
  var inkOverride: BloomColor?
  /// `.fullWidth()`: as wide as the stack it is in.
  var spansWidth = false
  /// `.iconOnly()`: a square of its height, its glyph alone.
  var iconOnlyFlag = false
  private var iconSide: Double?
  /// `.badge(3)`, `.badge(.dot)`: the mark at its top end.
  var badgeMark: TabBadge?
  /// `.link(href)`: the address its press opens (a press of its own wins).
  var href: String?
  /// `.popOnActivate()`: its label pops as a press turns the toggle on (the like's pop, `PopEffect`).
  var pops = false
  /// `.underline()`: a line under its texts (`bloomUnderline`), as the DOM's `text-decoration` on the button and Compose's `LocalUnderline`.
  var underlined = false
  /// The pop's progress (1 at rest), and whether the press that is waiting found the toggle off.
  @State private var pop = 1.0
  @State private var pressedOn = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.bloomPalette) private var palette
  @Environment(\.openURL) private var openURL

  public init(action: @escaping @MainActor () -> Void, @ViewBuilder label: () -> Label) {
    self.label = label()
    self.action = action
  }

  public init(@ViewBuilder label: () -> Label) {
    self.label = label()
    self.action = nil
  }

  struct Metrics { let height: CGFloat, padding: CGFloat, labelPadding: CGFloat, font: Tokens.Font, weight: Tokens.Weight }
  /// Its size's, whatever its style (glass never changes it).
  var metrics: Metrics { Self.metrics(for: side) }
  /// Bloom's Button scale (ADR 0015) on a touch screen: compact 28 (its target 44 past its box), regular 44, large 52; then the older rungs.
  static func metrics(for size: Tokens.ButtonSize) -> Metrics {
    switch size {
    case .xs: Metrics(height: 24, padding: 8, labelPadding: 2, font: .caption1, weight: .semibold)
    case .compact: Metrics(height: 28, padding: 8, labelPadding: 2, font: .body, weight: .medium)
    case .sm: Metrics(height: 32, padding: 8, labelPadding: 2, font: .body, weight: .medium)
    case .md: Metrics(height: 36, padding: 8, labelPadding: 4, font: .body, weight: .medium)
    case .regular: Metrics(height: 44, padding: 8, labelPadding: 4, font: .body, weight: .medium)
    case .lg: Metrics(height: 44, padding: 12, labelPadding: 4, font: .headline, weight: .medium)
    case .large: Metrics(height: 52, padding: 12, labelPadding: 4, font: .headline, weight: .medium)
    case .xl: Metrics(height: 56, padding: 16, labelPadding: 4, font: .headline, weight: .medium)
    }
  }

  /// The tone's colour role: a prominent Button's tint, a subtle one's soft tint (ADR 0015's one Button, the owner's rule of 2026-12-13:
  /// every style but plain is the toolbar's glass, as on Android and the web; the style and tint choose only its tint and the label's ink).
  var fillRole: Tokens.Color? {
    switch tone ?? (inToolbar && (appearance == .glass || appearance == .plain) ? .neutral : .accent) {
    case .neutral: nil
    case .accent, .vivid: .primary
    case .support: .secondary
    case .action: .tertiary
    case .success: .success
    case .warning: .warning
    case .danger: .error
    case .info: .info
    }
  }

  /// The one glass base: neutral (`glass`, `outline`, the neutral tone), tinted with the tone's colour (`solid`, `glassProminent`), with its
  /// soft colour (`subtle`), or with `.colors`' and `.inverted()`'s fill; a plain Button has none.
  var material: BloomMaterial {
    if appearance == .plain { return .flat }
    // Disabled: the original's disabled paint, the glass in one surface step (the palette's disabled tint), no dimming.
    if isDisabled { return .tinted(BloomColor(.popover)) }
    if let fillOverride { return .tinted(fillOverride) }
    guard let role = fillRole else { return .glass(.regular, interactive: true) }
    switch appearance {
    case .solid, .glassProminent: return .glassProminent(role)
    case .subtle: return .tinted(BloomColor(Tokens.Color(rawValue: role.rawValue + "Subtle") ?? role))
    case .glass, .outline, .plain: return .glass(.regular, interactive: true)
    }
  }

  var inkKey: String {
    guard let fillRole else { return "text" }
    let prefix = fillRole.rawValue
    return prefix + ((appearance == .solid || appearance == .glassProminent) ? "Foreground" : "SubtleForeground")
  }

  @ViewBuilder private var coloredLabel: some View {
    if isDisabled { label.bloomForeground(BloomColor(.textTertiary)) }
    else if let inkOverride { label.bloomForeground(inkOverride) }
    else { label.bloomForeground(themeKey: inkKey) }
  }

  public var body: some View {
    let m = metrics
    // A squircle is the continuous (superellipse) corner, a rounded box the circular one, both 27.4 % of the height (17 of 62); the rest a capsule.
    let shape = RoundedRectangle(
      cornerRadius: cornerRadius ?? (buttonShape == .squircle || buttonShape == .rounded ? m.height * 0.274 : 9999),
      style: buttonShape == .squircle ? .continuous : .circular
    )
    // A compound label needs its intrinsic width even on a pill.
    let iconShape = iconOnlyFlag ? (buttonShape ?? .circle) : (label is Icon ? buttonShape : nil)
    let iconWidth: CGFloat? = switch iconShape { case .circle, .squircle: m.height; case .pill: m.height * 1.5; default: nil }
    let button = coloredLabel
      .environment(\.bloomButtonGlyphSize, iconSide)
      .environment(\.bloomUnderline, underlined)
      .bloomFont(m.font)
      .bloomWeight(m.weight)
      .modifier(PopEffect(t: pops ? pop : 1, ring: inkOverride.map { palette.color($0) } ?? palette.color(inkKey)))
      .opacity(isLoading ? 0 : 1)
      .overlay {
        if isLoading {
          // Bloom's spinner at the size's glyph (an icon-only button's own table), in the label's ink.
          BloomSpinner(
            diameter: (label is Text || (side != .sm && side != .compact)) ? buttonSpinnerSide(side) : 16,
            color: inkOverride.map { palette.color($0) } ?? palette.color(inkKey)
          )
        }
      }
      .padding(.horizontal, iconWidth == nil ? m.padding + m.labelPadding : 0)
      .frame(minWidth: buttonShape == .fit ? m.height : nil, minHeight: m.height)
      .frame(width: fixedWidth ?? iconWidth, height: grouped || inToolbar ? m.height : fixedHeight ?? (iconWidth == nil ? nil : m.height))
      .frame(maxWidth: spansWidth ? .infinity : nil)
      .background {
        // Chosen (`.selected`), a Button lays the theme's wash on its glass (ADR 0015's `.wash`).
        if isPressed { shape.fill(palette.color(BloomColor(.wash))) }
      }
      .background {
        if let decorationView, bloomSourceDecorationVisible {
          decorationView.allowsHitTesting(false).accessibilityHidden(true)
        }
      }
      .overlay(alignment: .topTrailing) { if let badgeMark { ButtonBadge(badge: badgeMark) } }
      .bloomPress(material, in: shape, pressedFill: appearance == .plain ? "primarySubtle" : nil) {
        if pops { pressedOn = !isPressed }
        if let action { action() } else if let href, let url = URL(string: href) { openURL(url) }
      }
      .onChange(of: isPressed) { on in
        // The pop: a press that turned the toggle on (not `.selected` arriving on: a liked post's first frame, a refetch), on
        // `EngagementMotion.pop`, never under Reduce Motion. Turned off while it plays (an unlike, a like the server refused and the
        // write rolled back), the label is at rest.
        if pops && on && pressedOn && !reduceMotion {
          var t = Transaction()
          t.disablesAnimations = true
          withTransaction(t) { pop = 0 }
          withAnimation(Action.timing(EngagementMotion.pop)) { pop = 1 }
        } else if pop < 1 {
          var t = Transaction()
          t.disablesAnimations = true
          withTransaction(t) { pop = 1 }
        }
        pressedOn = false
      }
      // Disabled is its own paint (the material's disabled tint, the quiet text), not a dimming. Disabled or busy, it is still the
      // control the person pressed: the row around it does not take the tap (`bloomInertControl`, `NestedPress.swift`).
      .disabled(isDisabled || isLoading)
      .bloomInertControl(isDisabled || isLoading)
      .accessibilityAddTraits(isPressed ? .isSelected : [])
    if let accessibilityTitle { button.accessibilityLabel(accessibilityTitle) } else { button }
  }

  /// Keep the hit target, VoiceOver element and its styled face on the same native control.
  public func decoration<Decoration: View>(_ view: Decoration) -> Self {
    var button = self
    button.decorationView = AnyView(view)
    return button
  }
  public func shape(_ shape: Tokens.ButtonShape) -> Self { var b = self; b.buttonShape = shape; return b }
  public func pressed(_ value: Bool = true) -> Self { var b = self; b.isPressed = value; return b }
  public func bloomLabel(_ text: String) -> Self { var b = self; b.accessibilityTitle = text; return b }
  public func bloomFrame(width: Double? = nil, height: Double? = nil) -> Self {
    var b = self; b.fixedWidth = width.map { CGFloat($0) }; b.fixedHeight = height.map { CGFloat($0) }; return b
  }
  /// `.frame(width: .full)`: the button itself spans the stack (its fill too), as `.fullWidth()`.
  public func bloomFrame(width: Tokens.Length?, height: Tokens.Length? = nil) -> FrameHost<Self> {
    var b = self
    if width == .full { b.spansWidth = true }
    return FrameHost(width: width, height: height, content: b)
  }
  /// Keep the measured height and the full-width fill on the same control.
  /// A generic outer frame would leave both the tint and the hit area content-sized.
  public func bloomFrame(width: Tokens.Length, height: Double) -> FrameHost<Self> {
    bloomFrame(height: height).bloomFrame(width: width)
  }
  public func bloomBackground(_ fill: BloomColor) -> Self { var b = self; b.fillOverride = fill; return b }
  public func bloomCorner(_ token: Tokens.Corner) -> Self { bloomCorner(token.value ?? 0) }
  public func bloomCorner(_ points: Double) -> Self { var b = self; b.cornerRadius = points; return b }
  public func bloomForeground(_ ink: BloomColor) -> Self { var b = self; b.inkOverride = ink; return b }

  public func loading(_ value: Bool = true) -> Self { var b = self; b.isLoading = value; return b }
  public func bloomDisabled(_ value: Bool = true) -> Self { var b = self; b.isDisabled = value; return b }

  public func size(_ size: Tokens.ButtonSize) -> Self { var b = self; b.explicitSize = size; return b }
  public func style(_ style: Tokens.ButtonStyle) -> Self { var b = self; b.explicitStyle = style; return b }
  /// `.tint(.danger)`: the button's tone (its fill's role and its label's). `.tint(.inverse)`: the theme's text colour as the fill and its
  /// background as the label, in the scheme in scope (the web's `.bl-inverted`, Android's `inverted`).
  public func tint(_ tint: Tokens.ButtonTint) -> Self {
    var b = self
    if tint == .inverse {
      b.tone = .neutral
      b.fillOverride = BloomColor(.foreground)
      b.inkOverride = BloomColor(.background)
    } else {
      b.tone = Tokens.Tone(rawValue: tint.rawValue)
    }
    return b
  }
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> Self { var b = self; b.action = action; return b }

  /// `.selected(on)`: chosen (`.pressed`'s name in ADR 0015): a plain or glass Button on the wash, announced as selected.
  public func selected(_ value: Bool = true) -> Self { pressed(value) }
  public func fullWidth(_ value: Bool = true) -> Self { var b = self; b.spansWidth = value; return b }
  /// `.popOnActivate()`: a toggle's label pops as a press turns it on (`.selected`), as an engagement action's does.
  public func popOnActivate(_ value: Bool = true) -> Self { var b = self; b.pops = value; return b }
  public func iconSize(_ value: Tokens.IconSize) -> Self { iconSize(value.value) }
  public func iconSize(_ points: Double) -> Self { var b = self; b.iconSide = points; return b }
  public func iconOnly(_ value: Bool = true) -> Self { var b = self; b.iconOnlyFlag = value; return b }
  public func inverted(_ value: Bool = true) -> Self { value ? tint(.inverse) : self }
  /// `.colors(fill, label)`: a fill and a label of the app's own over the style's.
  public func colors(_ fill: BloomColor, _ ink: BloomColor) -> Self { var b = self; b.fillOverride = fill; b.inkOverride = ink; return b }
  public func badge(_ count: Int) -> Self { var b = self; b.badgeMark = count > 0 ? .count(count) : nil; return b }
  public func badge(_ mark: TabBadge?) -> Self { var b = self; b.badgeMark = mark; return b }
  public func link(_ address: String) -> Self { var b = self; b.href = address; return b }
  /// `.linkTone(.primary)`: a plain button drawn as a link, its label in the tone's ink.
  public func linkTone(_ tone: Tokens.LinkTone) -> Self {
    var b = self
    b.explicitStyle = .plain
    b.inkOverride = switch tone.rawValue { case "primary": BloomColor(.primary); case "secondary": BloomColor(.muted); default: BloomColor(.foreground) }
    return b
  }
  /// What a fine pointer adds (a hover's ink), a touch screen's pointer never sends: kept for the chain.
  public func hoverForeground(_ ink: BloomColor) -> Self { self }
  public func underline(_ value: Bool = true) -> Self { var b = self; b.underlined = value; return b }
  public func stopPropagation(_ value: Bool = true) -> Self { self }
}

struct BloomUnderlineKey: EnvironmentKey {
  static let defaultValue = false
}

extension EnvironmentValues {
  /// Whether the texts in here are underlined: a `Button(…).underline()`'s label (`Text` reads it beside its own `.underline()`).
  var bloomUnderline: Bool {
    get { self[BloomUnderlineKey.self] }
    set { self[BloomUnderlineKey.self] = newValue }
  }
}

/// A Button's badge (`.badge`): a dot of 8, or the count (above 99 `99+`) on a capsule 16 high, in the badge's tone, at its top end.
struct ButtonBadge: View {
  let badge: TabBadge
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let role: Tokens.Color = switch badge.tone {
    case .accent: .primary
    case .success: .success
    case .warning: .warning
    case .danger: .error
    case .info: .info
    }
    Group {
      if badge.count <= 0 {
        Circle().fill(palette.color(BloomColor(role))).frame(width: 8, height: 8)
      } else {
        Text(badge.count > 99 ? "99+" : "\(badge.count)")
          .bloomFont(.caption2)
          .bloomWeight(.semibold)
          .bloomForeground(BloomColor(.onPrimary))
          .padding(.horizontal, 4)
          .frame(minWidth: 16, minHeight: 16)
          .background(Capsule().fill(palette.color(BloomColor(role))))
      }
    }
    .offset(x: 4, y: -4)
    .allowsHitTesting(false)
  }
}

extension Button {
  /// `Button(Text("Like")).onPress { … }`: a label, then its press.
  public init(_ label: Label) {
    self.label = label
    self.action = nil
  }
}

extension Button where Label == Text {
  /// A text button whose action is supplied by the chain’s onPress modifier.
  public init(_ title: String) {
    self.init(Text(title))
  }

  /// `Button("Save") { save() }`.
  public init(_ title: String, action: @escaping @MainActor () -> Void) {
    self.label = Text(title)
    self.action = action
  }
}

// ---- Loading -----------------------------------------------------------------------------

/// `Loading()`, `ProgressView()`: Bloom's spinner (`Shapes.swift`), xs 16 / sm 20 / md 24 / lg 44, in its
/// tone's colour (the accent unless `.tint` names another, or `.bloomForeground` colours it), centred in
/// 16 of room.
public struct Loading: View {
  var explicitSide: Tokens.ControlSize? = nil
  var tone: Tokens.Tone = .accent
  var inkOverride: BloomColor? = nil
  /// `.style(.inline)`: centred in 16 of room (`spinner`), in the line's flow with no room of its own (`inline`), or a band across
  /// its container twice the spinner's height (`top`), as Android's and the DOM's.
  var placement: Tokens.LoadingStyle = .spinner
  @Environment(\.bloomControlSize) private var envSide
  var side: Tokens.ControlSize { explicitSide ?? envSide }
  @Environment(\.bloomPalette) private var palette

  public init() {}

  public var body: some View {
    let d: CGFloat = switch side {
    case .xs: 16
    case .sm: 20
    case .md: 24
    case .lg, .xl: 44
    }
    let spinner = BloomSpinner(diameter: d, color: inkOverride.map { palette.color($0) } ?? palette.color(Loading.role(tone)))
    Group {
      switch placement {
      case .spinner: spinner.padding(16)
      case .inline: spinner
      case .top: spinner.frame(maxWidth: .infinity).frame(height: d * 2)
      }
    }
    .accessibilityElement()
    .accessibilityLabel(String.common(.loading))
  }

  /// A tone's colour role, as the DOM's `.bl-progress.bl-tone-*`.
  static func role(_ tone: Tokens.Tone) -> BloomColor {
    switch tone {
    case .neutral: "foreground"
    case .support: "secondary"
    case .action: "tertiary"
    case .success: "success"
    case .warning: "warning"
    case .danger: "error"
    case .info: "info"
    default: "primary"
    }
  }

  public func controlSize(_ size: Tokens.ControlSize) -> Loading { var l = self; l.explicitSide = size; return l }
  public func size(_ size: Tokens.ControlSize) -> Loading { controlSize(size) }
  public func tint(_ tone: Tokens.Tone) -> Loading { var l = self; l.tone = tone; return l }
  public func bloomForeground(_ ink: BloomColor) -> Loading { var l = self; l.inkOverride = ink; return l }
  public func style(_ value: Tokens.LoadingStyle) -> Loading { var l = self; l.placement = value; return l }
}

/// `ProgressView()` is Bloom's `Loading()`.
public typealias ProgressView = Loading

/// A floating action reuses the same native material, hit target and accessibility action as Button.
public struct FAB<Leading: View, Detail: View>: View {
  let leading: Leading
  let detail: Detail
  private var appearance: Tokens.Appearance = .solid
  private var silhouette: Tokens.FabShape = .squircle
  private var side: Tokens.ControlSize = .md
  private var tone: Tokens.Tone = .accent
  private var compact = false
  private var title: String?
  private var press: @MainActor () -> Void = {}
  private var disabled = false

  public init(_ leading: Leading, @ViewBuilder detail: () -> Detail) {
    self.leading = leading; self.detail = detail()
  }
  public init(_ leading: Leading) where Detail == EmptyView { self.init(leading) { EmptyView() } }

  public func style(_ value: Tokens.Appearance) -> Self { var b = self; b.appearance = value; return b }
  public func shape(_ value: Tokens.FabShape) -> Self { var b = self; b.silhouette = value; return b }
  public func size(_ value: Tokens.ControlSize) -> Self { var b = self; b.side = value; return b }
  public func tint(_ value: Tokens.Tone) -> Self { var b = self; b.tone = value; return b }
  public func collapsed(_ value: Bool = true) -> Self { var b = self; b.compact = value; return b }
  public func bloomLabel(_ value: String) -> Self { var b = self; b.title = value; return b }
  public func bloomDisabled(_ value: Bool = true) -> Self { var b = self; b.disabled = value; return b }
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> Self { var b = self; b.press = action; return b }

  public var body: some View {
    let geometry: (Double, Double) = switch side {
    case .xs: (40, 20); case .sm: (48, 24); case .md: (50, 26); case .lg, .xl: (64, 32)
    }
    let extended = !compact && Detail.self != EmptyView.self
    let button = Button(action: press) {
      SwiftUI.HStack(spacing: 8) {
        if let glyph = leading as? Icon { glyph.size(geometry.1) } else { leading }
        if extended { detail }
      }
    }
    .style(Tokens.ButtonStyle(rawValue: appearance.rawValue) ?? .solid)
    .tint(Tokens.ButtonTint(rawValue: tone.rawValue) ?? .accent)
    .bloomFrame(width: extended ? nil : geometry.0, height: geometry.0)
    .bloomCorner((geometry.0 * (silhouette == .circle ? 0.5 : 0.28)).rounded())
    .bloomDisabled(disabled)
    if let title { button.bloomLabel(title) } else { button }
  }
}

#endif
