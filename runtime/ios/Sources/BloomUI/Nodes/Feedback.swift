// The display nodes drawn in the page's own colours, as Android draws them (runtime/android/so/oxy/bloom/ui/Display.kt,
// Inputs.kt's Admonition, Views.kt's IconCircle, SortableChipRow.kt's SortableChip): `Skeleton` and `SkeletonGroup` (what a
// screen shows while it loads, never a spinner), `Badge`, `Chip` (Bloom's Button as a chip, ADR 0015), `SortableChip`,
// `EmptyState`, `Admonition` and `IconCircle`.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

// ---- children --------------------------------------------------------------------------------

/// Children written as arguments (`Chip(Icon(.check), Text("On"))`): one view list, as a builder's would be (an `AnyView` keeps
/// its list, so a stack still spaces each child).
@MainActor func feedbackChildren<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) -> AnyView {
  var views: [AnyView] = [AnyView(first)]
  repeat views.append(AnyView(each rest))
  let list = views
  if list.count == 1 { return list[0] }
  return AnyView(ForEach(list.indices, id: \.self) { list[$0] })
}

// ---- tones -----------------------------------------------------------------------------------

extension Tokens.Tone {
  /// The tone's colour (`Tone.color`).
  var feedbackFill: Tokens.Color {
    switch self {
    case .neutral: .foreground
    case .accent, .vivid: .primary
    case .support: .secondary
    case .action: .tertiary
    case .success: .success
    case .warning: .warning
    case .danger: .error
    case .info: .info
    }
  }

  /// The ink on a solid fill of the tone (`Tone.on()`).
  var feedbackOn: Tokens.Color {
    switch self {
    case .neutral: .background
    case .accent, .vivid: .onPrimary
    case .support: .onSecondary
    case .action: .onTertiary
    case .danger: .onError
    case .success, .warning, .info: .white
    }
  }

  /// The tone's own ink on the page: its text colour where the theme has one (`Tone.text()`).
  var feedbackText: Tokens.Color {
    switch self {
    case .danger: .errorText
    case .success: .successText
    case .warning: .warningText
    case .info: .infoText
    case .accent, .vivid: .primaryText
    default: feedbackFill
    }
  }
}

// ---- Skeleton --------------------------------------------------------------------------------

/// The shimmer half-period: 1 to 0.4 in 750 ms and back, linear (`SHIMMER_DURATION` 1500, `SHIMMER_MIN` 0.4).
enum SkeletonShimmer {
  static let minimum = 0.4
  static let halfPeriod = 0.75
  static var animation: Animation { .linear(duration: halfPeriod).repeatForever(autoreverses: true) }
}

/// A skeleton's entrance: it fades in as it first appears, on the `fade` motion (the spec's `motion.fade`, 160 ms in-out quad), its
/// layout whole from its first frame (only its opacity moves); with Reduce Motion it is there at once. A group fades in as one.
enum SkeletonEntrance {
  /// The `fade` motion's length in milliseconds and its curve.
  static var timing: (duration: Double, curve: [Double]) { Tokens.Motion.fade.timing }
  static func animation(reduceMotion: Bool) -> Animation? {
    if reduceMotion { return nil }
    let c = timing.curve
    return .timingCurve(c[0], c[1], c[2], c[3], duration: timing.duration / 1000)
  }
  /// The opacity before it has appeared: none, or whole at once with Reduce Motion.
  static func initialOpacity(reduceMotion: Bool) -> Double { reduceMotion ? 1 : 0 }
}

/// A `SkeletonGroup`'s shimmer, which its shapes read so they pulse together (`LocalShimmer`); `nil` outside a group.
private struct SkeletonGroupDimKey: EnvironmentKey {
  static let defaultValue: Bool? = nil
}

extension EnvironmentValues {
  var bloomSkeletonGroupDim: Bool? {
    get { self[SkeletonGroupDimKey.self] }
    set { self[SkeletonGroupDimKey.self] = newValue }
  }
}

/// `Skeleton("circle")`: a shape of what is loading, `text`, `circle`, `pill` or `box` (any other name, `rect`, is a box), sized by
/// its frame; a `text` line is its font's line tall (`.leading(…)` the line's own height, else the font's, else a fifth over its
/// size, else `body`'s). Muted fill, 4 round as text, 8 as a box. Decorative: a `SkeletonGroup` announces what loads.
public struct Skeleton: View {
  let shape: String
  @State private var dim = false
  @State private var appeared = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.bloomSkeletonGroupDim) private var groupDim
  @Environment(\.bloomInk) private var ink
  @Environment(\.bloomPalette) private var palette

  public init(_ shape: String = "box") { self.shape = shape }

  /// The outline a shape name is drawn in.
  enum Form: Equatable { case circle, capsule, rounded(CGFloat) }

  static func form(_ shape: String) -> Form {
    switch shape {
    case "circle": .circle
    case "pill": .capsule
    case "text": .rounded(4)
    default: .rounded(8)
    }
  }

  /// A `text` line's height under the ink in scope.
  static func lineHeight(_ ink: BloomInk) -> Double {
    let size = ink.pointSize ?? ink.font.map { BloomTextStyle.step($0).size } ?? BloomTextStyle.step(.body).size
    if let leading = ink.leading { return leading.resolved(for: size) }
    if let font = ink.font {
      return BloomTextStyle.step(font).lineHeight ?? BloomTextStyle.step(font).size * 1.2
    }
    if let points = ink.pointSize { return points * 1.2 }
    return BloomTextStyle.step(.body).lineHeight ?? 20
  }

  public var body: some View {
    let fill = palette.color(BloomColor(.mutedFill))
    let dimmed = groupDim ?? dim
    Group {
      switch Self.form(shape) {
      case .circle: Circle().fill(fill)
      case .capsule: Capsule().fill(fill)
      case .rounded(let radius): RoundedRectangle(cornerRadius: radius, style: .circular).fill(fill)
      }
    }
    .frame(height: shape == "text" ? CGFloat(Self.lineHeight(ink)) : nil)
    .opacity(dimmed ? SkeletonShimmer.minimum : 1)
    .animation(SkeletonShimmer.animation, value: dimmed)
    // Alone it fades in as it appears; in a group the group does.
    .opacity(groupDim != nil || appeared ? 1 : SkeletonEntrance.initialOpacity(reduceMotion: reduceMotion))
    .animation(SkeletonEntrance.animation(reduceMotion: reduceMotion), value: appeared)
    .accessibilityHidden(true)
    .onAppear {
      if groupDim == nil { dim = true }
      appeared = true
    }
  }
}

/// `SkeletonGroup { … }`: the shapes of what is loading in a column, announced once as its label ("Loading" unless `.label`
/// names it), pulsing together and fading in as one.
public struct SkeletonGroup: View {
  let content: AnyView
  var label: String?
  @State private var dim = false
  @State private var appeared = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init<Content: View>(label: String? = nil, @ViewBuilder content: () -> Content) {
    self.content = AnyView(content())
    self.label = label
  }

  /// `SkeletonGroup(Skeleton("text"), Skeleton("text"))`.
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    self.content = feedbackChildren(first, repeat each rest)
  }

  public var body: some View {
    VStack(alignment: .start, spacing: .none) { content }
      .environment(\.bloomSkeletonGroupDim, dim)
      // The group fades in as one as it appears (`SkeletonEntrance`).
      .opacity(appeared ? 1 : SkeletonEntrance.initialOpacity(reduceMotion: reduceMotion))
      .animation(SkeletonEntrance.animation(reduceMotion: reduceMotion), value: appeared)
      .onAppear {
        dim = true
        appeared = true
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(label ?? String.common(.loading))
  }

  /// `.label("Loading agents")`: what VoiceOver reads of the group.
  public func bloomLabel(_ text: String) -> Self { var g = self; g.label = text; return g }
}

// ---- Badge -----------------------------------------------------------------------------------

extension Tokens.BadgeSize {
  /// Height (and least width), label font size and side padding (`BadgeSize`).
  var badgeMetrics: (height: CGFloat, font: Double, padding: CGFloat) {
    switch self {
    case .xs: (14, 10, 4)
    case .sm: (16, 11, 5)
    case .md: (20, 12, 6)
    case .lg: (24, 14, 8)
    case .labelSmall: (20, 12, 8)
    case .labelMedium: (24, 14, 10)
    }
  }
}

/// `Badge("3")`, `Badge(count).max(99)`, `Badge().dot()`: a count or a label on a capsule, a dot with none. A count above `.max`
/// reads `{max}+`; `.icon` is a glyph before the label. `solid` the tone's colour, `subtle` it at 16 %, `outlined` its 1 pt edge,
/// `onMedia` white on black at 55 %.
public struct Badge: View {
  let text: String?
  let count: Int?
  var appearance: Tokens.BadgeStyle = .solid
  var tone: Tokens.Tone = .accent
  var side: Tokens.BadgeSize = .md
  var glyph: Glyph?
  var isDot = false
  var maximum: Int?
  /// Where it sits on the view it is attached to (`.badge(…)`, `bloomBadge(_:)`); alone it changes nothing.
  var corner: Tokens.BadgePlacement = .topRight
  @Environment(\.bloomPalette) private var palette

  public init() { text = nil; count = nil }
  public init(_ text: String?) { self.text = text; count = nil }
  public init(_ count: Int) { text = nil; self.count = count }

  /// What the badge reads: the label, or the count capped at `max`.
  var shownText: String? {
    if let count { return maximum.map { count > $0 ? "\($0)+" : "\(count)" } ?? "\(count)" }
    return text
  }

  /// (fill, ink, edge) by style.
  var colors: (fill: BloomColor, ink: BloomColor, edge: BloomColor) {
    switch appearance {
    case .solid: (BloomColor(tone.feedbackFill), BloomColor(tone.feedbackOn), BloomColor(.transparent))
    case .subtle: (BloomColor(tone.feedbackFill, opacity: 0.16), BloomColor(tone.feedbackText), BloomColor(.transparent))
    case .outlined: (BloomColor(.transparent), BloomColor(tone.feedbackText), BloomColor(tone.feedbackFill))
    case .onMedia: (BloomColor(.black, opacity: 0.55), BloomColor(.white), BloomColor(.transparent))
    }
  }

  public var body: some View {
    let m = side.badgeMetrics
    let c = colors
    let label = shownText
    if isDot || (label == nil && glyph == nil) {
      Circle().fill(palette.color(c.fill))
        .overlay { Circle().strokeBorder(palette.color(c.edge), lineWidth: 1) }
        .frame(width: m.height / 2, height: m.height / 2)
    } else {
      SwiftUI.HStack(spacing: 3) {
        if let glyph { Icon(glyph).size(.xs) }
        if let label {
          Text(label).bloomFont(m.font).bloomLeading(m.font + 4).bloomWeight(.semibold).lines(1)
        }
      }
      .bloomForeground(c.ink)
      .padding(.horizontal, m.padding)
      .frame(minWidth: m.height, minHeight: m.height)
      .background { Capsule().fill(palette.color(c.fill)) }
      .overlay { Capsule().strokeBorder(palette.color(c.edge), lineWidth: 1) }
    }
  }

  public func style(_ value: Tokens.BadgeStyle) -> Self { var b = self; b.appearance = value; return b }
  public func tint(_ value: Tokens.Tone) -> Self { var b = self; b.tone = value; return b }
  public func size(_ value: Tokens.BadgeSize) -> Self { var b = self; b.side = value; return b }
  public func icon(_ value: Glyph?) -> Self { var b = self; b.glyph = value; return b }
  public func dot(_ value: Bool = true) -> Self { var b = self; b.isDot = value; return b }
  public func max(_ value: Int) -> Self { var b = self; b.maximum = value; return b }
  public func placement(_ value: Tokens.BadgePlacement) -> Self { var b = self; b.corner = value; return b }
}

/// How far an attached badge's edges reach past its view's corner, as the kit's (`top: -4, right: -4`).
let bloomBadgeOutset: CGFloat = 4

extension View {
  /// `view.badge(Badge(…))`: the badge on the corner its `.placement` names (the top right by default), its edges 4 past the view's,
  /// physical corners whatever the layout direction, as the DOM's `.bl-badged` and Compose's `BloomBadged` draw it. The view keeps its
  /// size and place; the badge hangs over it and takes no room.
  public func bloomBadge(_ badge: Badge) -> some View { modifier(AttachedBadge(badge: badge, corner: badge.corner)) }

  /// `view.badge(view)`: any view as a badge, on the top right corner.
  public func bloomBadge<B: View>(_ badge: B) -> some View { modifier(AttachedBadge(badge: badge, corner: .topRight)) }
}

/// A badge over its view's corner: physical corners (SwiftUI's leading and trailing turn round in a right-to-left layout), 4 past it.
private struct AttachedBadge<B: View>: ViewModifier {
  let badge: B
  let corner: Tokens.BadgePlacement
  @Environment(\.layoutDirection) private var direction

  func body(content: Content) -> some View {
    let top = corner == .topRight || corner == .topLeft
    let right = corner == .topRight || corner == .bottomRight
    // Trailing is the right in a left-to-right layout and the left in a right-to-left one; an offset's x is always physical.
    let trailing = right == (direction == .leftToRight)
    content.overlay(alignment: Alignment(horizontal: trailing ? .trailing : .leading, vertical: top ? .top : .bottom)) {
      badge.offset(x: right ? bloomBadgeOutset : -bloomBadgeOutset, y: top ? -bloomBadgeOutset : bloomBadgeOutset)
    }
  }
}

// ---- Chip ------------------------------------------------------------------------------------

extension Tokens.ChipSize {
  /// A chip's rung as a Button's (ADR 0015): `sm` the small chip, the Button's `xs` (24 tall, 12 on a 16 line) with its label at
  /// medium (`caption-1-medium`); `xs`, `md` to `xl` compact; `2xl` regular.
  var buttonSize: Tokens.ButtonSize {
    switch self {
    case .sm: .xs
    case .xxl: .regular
    default: .compact
    }
  }
}

/// `Chip(Text("Swift"))`, `Chip("Swift").toggle($on)`: Bloom's Button as a chip (ADR 0015), a compact pill, `subtle` unless it says;
/// chosen (`.selected`, or on through `.toggle`) it is the solid pill of its tint. `.onClose` adds a second Button, a compact plain
/// circle named its label ("Remove"). The chip draws nothing of its own: its sizes, palettes and states are the Button's
/// (`inverted` is an outlined one).
public struct Chip: View {
  let title: String?
  let content: AnyView?
  var appearance: Tokens.ChipStyle = .subtle
  var tone: Tokens.Tone?
  var side: Tokens.ChipSize = .md
  var binding: Binding<Bool>?
  var isSelected = false
  var close: (@MainActor () -> Void)?
  var closeLabel = "Remove"
  var press: (@MainActor () -> Void)?
  var isDisabled = false
  var accessibilityTitle: String?

  public init(_ title: String) { self.title = title; content = nil }

  public init<Content: View>(_ title: String? = nil, @ViewBuilder content: () -> Content) {
    self.title = title
    self.content = AnyView(content())
  }

  /// `Chip(Icon(.shieldCheck), Text("Trusted"))`.
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    title = nil
    content = feedbackChildren(first, repeat each rest)
  }

  /// Chosen: on through its toggle, else `.selected`.
  var chosen: Bool { binding?.wrappedValue ?? isSelected }

  /// The Button style it is drawn as.
  var buttonStyle: Tokens.ButtonStyle {
    if chosen { return .solid }
    switch appearance {
    case .solid: return .solid
    case .outline, .inverted: return .outline
    case .plain: return .plain
    case .subtle: return .subtle
    }
  }

  private var mainButton: Button<AnyView> {
    var button = Button(label: {
      AnyView(SwiftUI.HStack(spacing: 2) {
        if let title { side == .sm ? Text(title).lines(1).bloomWeight(.medium) : Text(title).lines(1) }
        if let content { side == .sm ? AnyView(content.bloomWeight(.medium)) : content }
      })
    })
    .size(side.buttonSize)
    .style(buttonStyle)
    .tint(Tokens.ButtonTint(rawValue: (tone ?? .accent).rawValue) ?? .accent)
    .bloomDisabled(isDisabled)
    if binding != nil || isSelected { button = button.pressed(chosen) }
    if let binding {
      button = button.bloomOnPress {
        binding.wrappedValue.toggle()
        press?()
      }
    } else if let press {
      button = button.bloomOnPress(press)
    }
    if let accessibilityTitle { button = button.bloomLabel(accessibilityTitle) }
    return button
  }

  public var body: some View {
    SwiftUI.HStack(spacing: 2) {
      mainButton
      if let close {
        Button(Icon(.close).size(.sm))
          .bloomOnPress(close)
          .size(.compact)
          .style(.plain)
          .bloomLabel(closeLabel)
          .iconOnly()
          .shape(.circle)
          .bloomDisabled(isDisabled)
      }
    }
  }

  public func style(_ value: Tokens.ChipStyle) -> Self { var c = self; c.appearance = value; return c }
  public func tint(_ value: Tokens.Tone) -> Self { var c = self; c.tone = value; return c }
  /// `.tint(on ? .success : none)`: none keeps the chip's own tone.
  @_disfavoredOverload public func tint(_ value: Tokens.Tone?) -> Self { var c = self; c.tone = value; return c }
  public func size(_ value: Tokens.ChipSize) -> Self { var c = self; c.side = value; return c }
  public func toggle(_ value: Binding<Bool>) -> Self { var c = self; c.binding = value; return c }
  public func selected(_ value: Bool = true) -> Self { var c = self; c.isSelected = value; return c }
  /// `.onClose { remove() }`, `.onClose({ remove() }, "Remove tag")`.
  public func onClose(_ action: @escaping @MainActor () -> Void) -> Self { var c = self; c.close = action; return c }
  public func onClose(_ action: @escaping @MainActor () -> Void, _ label: String?) -> Self {
    var c = self
    c.close = action
    if let label { c.closeLabel = label }
    return c
  }
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> Self { var c = self; c.press = action; return c }
  public func bloomDisabled(_ value: Bool = true) -> Self { var c = self; c.isDisabled = value; return c }
  public func bloomLabel(_ text: String) -> Self { var c = self; c.accessibilityTitle = text; return c }
}

// ---- SortableChip ----------------------------------------------------------------------------

/// `SortableChip(key, label, Chip(…))`: one chip of a `SortableChipRow`. `key` is its identity across moves, `label` what a screen
/// reader says of it when it is moved; the content is the chip itself. Outside a row it is its content.
public struct SortableChip: View {
  public let key: String
  public let label: String
  let content: AnyView

  public init<Content: View>(_ key: String, _ label: String, _ content: Content) {
    self.key = key
    self.label = label
    self.content = AnyView(content)
  }

  public init<Content: View>(_ key: String, _ label: String, @ViewBuilder content: () -> Content) {
    self.init(key, label, content())
  }

  /// In a row, the row's drag and accessibility actions (SortableChipRow.swift); outside one, the content alone.
  public var body: some View { content.modifier(BloomSortableChipHook(key: key, label: label)) }
}

// ---- EmptyState ------------------------------------------------------------------------------

/// `EmptyState("No messages").icon(.chat3).description("Say hello").action(Button("New"))`: a titled explanation with a glyph,
/// centred, its content between the explanation and the actions. `.illustration` is a view above the title in place of the icon,
/// `.caption` a view under the actions. `comfortable` 24 / 32 in and 12 apart, the title `title-3`; `compact` 16 in, 8 apart,
/// the title `headline`.
public struct EmptyState: View {
  let title: String?
  let content: AnyView?
  var glyph: Glyph?
  var descriptionText: String?
  var appearance: Tokens.EmptyStateStyle = .comfortable
  var mediaKind: Tokens.EmptyStateMedia = .glyph
  var actionView: AnyView?
  var secondaryActionView: AnyView?
  var illustrationView: AnyView?
  var captionView: AnyView?

  public init(_ title: String? = nil) { self.title = title; content = nil }

  public init<Content: View>(_ title: String? = nil, @ViewBuilder content: () -> Content) {
    self.title = title
    self.content = AnyView(content())
  }

  /// `EmptyState("Nothing here", Text("…"))`.
  public init<First: View, each Rest: View>(_ title: String?, _ first: First, _ rest: repeat each Rest) {
    self.title = title
    content = feedbackChildren(first, repeat each rest)
  }

  var compact: Bool { appearance == .compact }

  /// (padding across, padding down, gap).
  var metrics: (horizontal: CGFloat, vertical: CGFloat, gap: Double) {
    compact ? (16, 16, 8) : (24, 32, 12)
  }

  public var body: some View {
    let m = metrics
    VStack(alignment: .center, spacing: m.gap) {
      if let illustrationView {
        illustrationView
      } else if let glyph {
        if mediaKind == .circle {
          Icon(glyph).size(compact ? .md : .lg)
            .bloomForeground(BloomColor(.muted))
            .frame(width: compact ? 48 : 64, height: compact ? 48 : 64)
            .bloomMaterial(.solid(.mutedFill), in: Circle())
        } else {
          Icon(glyph).size(compact ? .lg : .xl).bloomForeground(BloomColor(.muted))
        }
      }
      if let title {
        Text(title)
          .bloomFont(compact ? .headline : .title3)
          .bloomWeight(.semibold)
          .textAlign(.center)
      }
      if let descriptionText {
        Text(descriptionText)
          .bloomFont(.body)
          .bloomForeground(BloomColor(.muted))
          .textAlign(.center)
          .bloomFrame(maxWidth: 360)
      }
      if let content { content }
      if actionView != nil || secondaryActionView != nil {
        VStack(alignment: .center, spacing: 8) {
          if let actionView { actionView }
          if let secondaryActionView { secondaryActionView }
        }
      }
      if let captionView { captionView }
    }
    .padding(.horizontal, m.horizontal)
    .padding(.vertical, m.vertical)
    .frame(maxWidth: .infinity)
  }

  public func icon(_ value: Glyph?) -> Self { var e = self; e.glyph = value; return e }
  public func description(_ value: String?) -> Self { var e = self; e.descriptionText = value; return e }
  public func style(_ value: Tokens.EmptyStateStyle) -> Self { var e = self; e.appearance = value; return e }
  public func media(_ value: Tokens.EmptyStateMedia) -> Self { var e = self; e.mediaKind = value; return e }
  public func action<V: View>(_ view: V?) -> Self { var e = self; e.actionView = view.map { AnyView($0) }; return e }
  public func secondaryAction<V: View>(_ view: V?) -> Self { var e = self; e.secondaryActionView = view.map { AnyView($0) }; return e }
  public func illustration<V: View>(_ view: V?) -> Self { var e = self; e.illustrationView = view.map { AnyView($0) }; return e }
  public func caption<V: View>(_ view: V?) -> Self { var e = self; e.captionView = view.map { AnyView($0) }; return e }
}

// ---- Admonition ------------------------------------------------------------------------------

extension Tokens.AdmonitionStyle {
  /// (subtle fill, glyph ink, solid edge) by style (`TONE_MAP`).
  var admonitionRoles: (fill: Tokens.Color, accent: Tokens.Color, solid: Tokens.Color) {
    switch self {
    case .info: (.infoSubtle, .infoText, .info)
    case .tip: (.successSubtle, .successText, .success)
    case .warning: (.warningSubtle, .warningText, .warning)
    case .error: (.errorSubtle, .errorText, .error)
    case .apology: (.mutedFill, .muted, .muted)
    }
  }

  var admonitionGlyph: Glyph {
    switch self {
    case .info: .information
    case .tip: .lightbulb
    case .warning: .alert
    case .error: .forbid
    case .apology: .emotionUnhappy
    }
  }
}

/// An admonition's measures by size: padding, glyph-to-text gap, glyph, gap between its texts, font size and line.
struct AdmonitionGeometry: Equatable {
  let padding: CGFloat, rowGap: CGFloat, icon: Double, contentGap: CGFloat, fontSize: Double, lineHeight: Double

  static func of(_ size: Tokens.ControlSize) -> AdmonitionGeometry {
    switch size {
    case .xs: AdmonitionGeometry(padding: 8, rowGap: 8, icon: 16, contentGap: 2, fontSize: 12, lineHeight: 18)
    case .sm: AdmonitionGeometry(padding: 12, rowGap: 10, icon: 18, contentGap: 3, fontSize: 13, lineHeight: 20)
    case .md: AdmonitionGeometry(padding: 16, rowGap: 12, icon: 20, contentGap: 4, fontSize: 14, lineHeight: 22)
    case .lg, .xl: AdmonitionGeometry(padding: 20, rowGap: 16, icon: 24, contentGap: 6, fontSize: 16, lineHeight: 24)
    }
  }
}

/// `Admonition(Text(…)).style(.warning)`: Bloom's notice: the style's subtle tint, 16 round, a 1 pt edge of its solid colour at
/// 30 %, then its glyph (information, light bulb, alert, forbid, unhappy face) in the tint's text colour beside the text, 14/22 in
/// the foreground at `md`.
public struct Admonition: View {
  let text: String?
  let content: AnyView?
  var kind: Tokens.AdmonitionStyle = .info
  var side: Tokens.ControlSize = .md
  @Environment(\.bloomPalette) private var palette

  public init(_ text: String) { self.text = text; content = nil }

  public init<Content: View>(_ text: String? = nil, @ViewBuilder content: () -> Content) {
    self.text = text
    self.content = AnyView(content())
  }

  /// `Admonition(Text(title).weight(.medium), Text(body))`.
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    text = nil
    content = feedbackChildren(first, repeat each rest)
  }

  public var body: some View {
    let g = AdmonitionGeometry.of(side)
    let roles = kind.admonitionRoles
    let shape = RoundedRectangle(cornerRadius: 16, style: .circular)
    SwiftUI.HStack(alignment: .top, spacing: g.rowGap) {
      Icon(kind.admonitionGlyph).size(g.icon).bloomForeground(BloomColor(roles.accent))
      SwiftUI.VStack(alignment: .leading, spacing: g.contentGap) {
        if let text { Text(text) }
        if let content { content }
      }
      .bloomFont(g.fontSize)
      .bloomLeading(g.lineHeight)
      .bloomForeground(BloomColor(.foreground))
      .frame(maxWidth: .infinity, minHeight: 20, alignment: .leading)
    }
    .padding(g.padding)
    .frame(maxWidth: .infinity, alignment: .leading)
    .bloomMaterial(.solid(roles.fill), in: shape)
    .overlay { shape.strokeBorder(palette.color(BloomColor(roles.solid, opacity: 0.3)), lineWidth: 1) }
  }

  public func style(_ value: Tokens.AdmonitionStyle) -> Self { var a = self; a.kind = value; return a }
  public func size(_ value: Tokens.ControlSize) -> Self { var a = self; a.side = value; return a }
}

// ---- IconCircle ------------------------------------------------------------------------------

/// `IconCircle(.shieldCheck)`: a glyph in the primary ink on the primary-subtle disc, 64 across (52 at `lg`), the glyph at its
/// size's icon size (`xl`, 28, by default).
public struct IconCircle: View {
  let glyph: Glyph
  var side: Tokens.IconCircleSize = .xl

  public init(_ glyph: Glyph) { self.glyph = glyph }

  var diameter: CGFloat { side == .lg ? 52 : 64 }
  var iconSize: Tokens.IconSize { Tokens.IconSize(rawValue: side.rawValue) ?? .xl }

  public var body: some View {
    Icon(glyph).size(iconSize)
      .bloomForeground(BloomColor(.primary))
      .frame(width: diameter, height: diameter)
      .bloomMaterial(.solid(.primarySubtle), in: Circle())
  }

  public func size(_ value: Tokens.IconCircleSize) -> Self { var c = self; c.side = value; return c }
}
#endif
