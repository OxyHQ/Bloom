// The universal modifiers (`spec/language.json` `universal`), as `.bloom<Name>` on any view:
// the Swift backend writes `.padding(.horizontal, .lg)` as `.bloomPadding(.horizontal, .lg)`,
// out of SwiftUI's own overloads (docs/native-runtime-api.mdx, "Modifiers"). The inherited
// ones (`foreground`, `font`, `weight`, `lines`) are environment values the nodes read; the
// layout ones are layout values Bloom's stacks read (Layout/FlexLayout.swift).
#if canImport(SwiftUI)
import SwiftUI
#if os(iOS)
import UIKit
#endif

// ---- inherited: what a subtree's text and glyphs draw with ---------------------------

/// Author-facing color roles and the component palette both resolve against the current theme.
enum BloomForeground: Sendable, Equatable {
  case role(BloomColor)
  case themeKey(String)
}

/// The text and glyph style a subtree inherits.
public struct BloomInk: Sendable, Equatable {
  public var font: Tokens.Font? = nil
  var pointSize: Double? = nil
  /// `.font(.mono)`, `.font(.display)`, `.font(.systemMono)`, `.font(.hand)`: the face, which keeps the size (the spec's `fontFamily`).
  var face: Tokens.Font? = nil
  var leading: BloomLeading? = nil
  var tracking: BloomTracking? = nil
  var textCase: Tokens.TextCase? = nil
  public var weight: Tokens.Weight? = nil
  var foregroundSource: BloomForeground? = nil
  public var foreground: BloomColor? {
    get { if case .role(let color) = foregroundSource { return color }; return nil }
    set { foregroundSource = newValue.map(BloomForeground.role) }
  }

  func foregroundColor(in palette: BloomPalette) -> SwiftUI.Color {
    switch foregroundSource {
    case .role(let color): palette.color(color)
    case .themeKey(let key): palette.color(key)
    case nil: palette.color(.foreground)
    }
  }
  public var opacity: Double? = nil
  public init() {}
}

struct InkKey: EnvironmentKey {
  static let defaultValue = BloomInk()
}

extension EnvironmentValues {
  public var bloomInk: BloomInk {
    get { self[InkKey.self] }
    set { self[InkKey.self] = newValue }
  }
}

extension Tokens.Weight {
  var number: Int {
    switch self {
    case .light: 300
    case .regular: 400
    case .medium: 500
    case .semibold: 600
    case .bold: 700
    case .extrabold: 800
    }
  }
}

extension View {
  public func bloomFont(_ font: Tokens.Font) -> some View {
    transformEnvironment(\.bloomInk) { ink in
      if font.isFace { ink.face = font } else { ink.font = font; ink.pointSize = nil }
    }
  }

  public func bloomFont(_ points: Double) -> some View {
    transformEnvironment(\.bloomInk) { $0.font = nil; $0.pointSize = points }
  }

  public func bloomLeading(_ token: Tokens.Leading) -> some View {
    transformEnvironment(\.bloomInk) { $0.leading = .multiple(token.value) }
  }

  public func bloomLeading(_ points: Double) -> some View {
    transformEnvironment(\.bloomInk) { $0.leading = .points(points) }
  }

  public func bloomWeight(_ weight: Tokens.Weight) -> some View {
    transformEnvironment(\.bloomInk) { $0.weight = weight }
  }

  public func bloomTracking(_ token: Tokens.Tracking) -> some View {
    bloomTracking(.em(token.value))
  }

  /// `.tracking(0.5)`: points a view computes or writes as a number (the spec's `points`).
  public func bloomTracking(_ points: Double) -> some View { bloomTracking(.points(points)) }

  public func bloomTracking(_ amount: BloomTracking) -> some View {
    transformEnvironment(\.bloomInk) { $0.tracking = amount }
  }

  /// The ink of the subtree's text and glyphs: a colour role (`.foregroundStyle(.muted)`),
  /// at an opacity (`.primary.opacity(0.5)`).
  public func bloomForeground(_ color: BloomColor) -> some View {
    transformEnvironment(\.bloomInk) { $0.foreground = color }
  }

  func bloomForeground(themeKey: String) -> some View {
    transformEnvironment(\.bloomInk) { $0.foregroundSource = .themeKey(themeKey) }
  }

  /// `.label("Likes")`: what VoiceOver reads.
  /// Overlay content follows its host's bounds without influencing its proposed size.
  public func bloomOverlay<Layer: View>(_ layer: Layer, _ anchor: Tokens.OverlayAlignment = .center) -> some View {
    let alignment: SwiftUI.Alignment = switch anchor {
    case .center: .center
    case .leading: .leading
    case .trailing: .trailing
    case .top: .top
    case .bottom: .bottom
    case .topLeading: .topLeading
    case .topTrailing: .topTrailing
    case .bottomLeading: .bottomLeading
    case .bottomTrailing: .bottomTrailing
    }
    return overlay(alignment: alignment) { layer }
  }

  public func bloomLabel(_ text: String) -> some View { accessibilityLabel(text) }

  /// `.headingLevel(2)`: a heading of that level for VoiceOver and nothing drawn, as the web's `role="heading"` with its
  /// `aria-level` (Compose has no level: `semantics { heading() }`).
  public func bloomHeadingLevel(_ level: Int) -> some View {
    let heading: AccessibilityHeadingLevel =
      switch level {
      case 1: .h1
      case 2: .h2
      case 3: .h3
      case 4: .h4
      case 5: .h5
      case 6: .h6
      default: .unspecified
      }
    return accessibilityAddTraits(.isHeader).accessibilityHeading(heading)
  }

  /// `.controlSize(.sm)`: the size the subtree's controls take.
  public func bloomControlSize(_ size: Tokens.ControlSize) -> some View {
    environment(\.bloomControlSize, size)
  }

  /// `.disabled(true)`.
  public func bloomDisabled(_ disabled: Bool = true) -> some View {
    self.disabled(disabled)
  }

  /// `.haptics(false)`: nothing inside plays a haptic (`HapticModifier` asks `bloomHapticsEnabled`).
  public func bloomHaptics(_ enabled: Bool) -> some View {
    environment(\.bloomHapticsEnabled, enabled)
  }

  /// `.rootToolbarLeading { … }`: what leads the top toolbar of every root screen within (a shell's menu button, BloomUI's `AppShell(menuButton: true)`).
  /// Not drawn on iOS yet (iOS is paused): the system's navigation bar keeps the leading items the screen declares.
  public func bloomRootToolbarLeading<Leading: View>(_ leading: @escaping () -> Leading) -> some View { self }

  /// `.rootToolbarLeading(menu ? { … } : none)`: the same, chosen by a condition.
  public func bloomRootToolbarLeading<Leading: View>(_ leading: (() -> Leading)?) -> some View { self }

  /// `.rootToolbarLeading(none)`: none within.
  public func bloomRootToolbarLeading(_ none: Never?) -> some View { self }

  /// `.rootToolbarTrailing { … }`: what ends the top toolbar of every screen within, after its own actions (an app's notification bell).
  /// Not drawn on iOS yet (iOS is paused, as `.rootToolbarLeading`): the system's navigation bar keeps the trailing items the screen declares.
  public func bloomRootToolbarTrailing<Trailing: View>(_ trailing: @escaping () -> Trailing) -> some View { self }

  /// `.rootToolbarTrailing(bell ? { … } : none)`: the same, chosen by a condition.
  public func bloomRootToolbarTrailing<Trailing: View>(_ trailing: (() -> Trailing)?) -> some View { self }

  /// `.rootToolbarTrailing(none)`: none within.
  public func bloomRootToolbarTrailing(_ none: Never?) -> some View { self }

  /// `.replacesRootToolbarLeading(active) { … }`: while `active`, the root screens within lead with the view in place of the shell's control. iOS
  /// draws no shell's control yet (as `.rootToolbarLeading`), so there is nothing to replace.
  public func bloomReplacesRootToolbarLeading<Leading: View>(_ active: Bool, _ content: @escaping () -> Leading) -> some View { self }
}

// ---- layout -------------------------------------------------------------------------

extension Tokens.Length {
  /// Its points as a padding, a gap or an inset reads them: a share of the parent is no room there (CSS's percentage padding has
  /// no twin in SwiftUI or Compose).
  var points: CGFloat { CGFloat(value) }
}

extension Tokens.Edge {
  var set: SwiftUI.Edge.Set {
    switch self {
    case .all: .all
    case .horizontal: .horizontal
    case .vertical: .vertical
    case .top: .top
    case .bottom: .bottom
    case .leading, .left: .leading
    case .trailing, .right: .trailing
    }
  }
}

extension View {
  /// `.padding(.lg)`, `.padding(.horizontal, .lg)`.
  public func bloomPadding(_ edge: Tokens.Edge = .all, _ space: Tokens.Padding) -> some View {
    padding(edge.set, space.points)
  }

  public func bloomPadding(_ space: Tokens.Padding) -> some View { padding(.all, space.points) }

  /// `.padding(8)`: points on every edge.
  public func bloomPadding(_ points: Double) -> some View { padding(.all, CGFloat(points)) }

  /// `.padding(12)`: points.
  public func bloomPadding(_ edge: Tokens.Edge = .all, _ points: Double) -> some View {
    padding(edge.set, CGFloat(points))
  }

  public func bloomMargin(_ space: Tokens.Margin) -> some View { bloomMargin(.all, space) }

  @ViewBuilder public func bloomMargin(_ edge: Tokens.Edge, _ space: Tokens.Margin) -> some View {
    if space == .auto {
      switch edge {
      case .all: frame(maxWidth: .infinity, maxHeight: .infinity)
      case .horizontal: frame(maxWidth: .infinity)
      case .vertical: frame(maxHeight: .infinity)
      case .leading, .left: frame(maxWidth: .infinity, alignment: .trailing)
      case .trailing, .right: frame(maxWidth: .infinity, alignment: .leading)
      case .top: frame(maxHeight: .infinity, alignment: .bottom)
      case .bottom: frame(maxHeight: .infinity, alignment: .top)
      }
    } else {
      padding(edge.set, space.points)
    }
  }

  public func bloomMargin(_ points: Double) -> some View { padding(.all, CGFloat(points)) }

  public func bloomMargin(_ edge: Tokens.Edge, _ points: Double) -> some View {
    padding(edge.set, CGFloat(points))
  }

  /// Bloom's flex utilities write the same factors as the shared language scale.
  @ViewBuilder public func bloomFlex(_ token: Tokens.Flex) -> some View {
    switch token {
    case .one: layoutValue(key: FlexGrowKey.self, value: 1)
        .layoutValue(key: FlexShrinkKey.self, value: 1).layoutValue(key: FlexZeroBasisKey.self, value: true)
    case .auto: layoutValue(key: FlexGrowKey.self, value: 1)
        .layoutValue(key: FlexShrinkKey.self, value: 1).layoutValue(key: FlexZeroBasisKey.self, value: false)
    case .initial: layoutValue(key: FlexGrowKey.self, value: 0)
        .layoutValue(key: FlexShrinkKey.self, value: 1).layoutValue(key: FlexZeroBasisKey.self, value: false)
    case .none: layoutValue(key: FlexGrowKey.self, value: 0)
        .layoutValue(key: FlexShrinkKey.self, value: 0).layoutValue(key: FlexZeroBasisKey.self, value: false)
    case .grow: layoutValue(key: FlexGrowKey.self, value: 1)
    }
  }

  /// `.flex(2)`: a factor the view computes or writes as a number (CSS's `flex: 2`: grow that much, shrink 1, from a basis of 0).
  public func bloomFlex(_ factor: Double) -> some View {
    layoutValue(key: FlexGrowKey.self, value: factor)
      .layoutValue(key: FlexShrinkKey.self, value: 1).layoutValue(key: FlexZeroBasisKey.self, value: factor > 0)
  }

  public func bloomGrow() -> some View { bloomFlex(.one) }

  /// `.basis("64")`, `.basis(.lg)`, `.basis("1/3")`, `.basis(.fit)`: the view's length along its stack's axis before the room left
  /// is shared (CSS's `flex-basis`), over a flex's own basis; outside a stack, nothing.
  public func bloomBasis(_ length: Tokens.Length) -> some View {
    layoutValue(key: FlexBasisKey.self, value: length)
  }

  public func bloomShrink(_ shrink: Tokens.Shrink = .normal) -> some View {
    layoutValue(key: FlexShrinkKey.self, value: shrink.value)
  }

  /// `.frame(width: .full)`, `.frame(width: .lg)`, `.frame(height: …)`.
  public func bloomFrame(width: Tokens.Length? = nil, height: Tokens.Length? = nil) -> FrameHost<Self> {
    FrameHost(width: width, height: height, content: self)
  }

  /// `.frame(width: 120)`: points.
  public func bloomFrame(width: Double? = nil, height: Double? = nil) -> some View {
    frame(width: width.map { CGFloat($0) }, height: height.map { CGFloat($0) })
  }

  /// A relative or tokenised axis can be paired with a measured axis.
  public func bloomFrame(width: Tokens.Length, height: Double) -> some View {
    FrameHost(width: width, height: nil, content: frame(height: CGFloat(height)))
  }
  /// An optional measured height: none leaves the height to the content.
  @_disfavoredOverload public func bloomFrame(width: Tokens.Length, height: Double?) -> some View {
    FrameHost(width: width, height: nil, content: frame(height: height.map { CGFloat($0) }))
  }
  public func bloomFrame(width: Double, height: Tokens.Length) -> some View {
    FrameHost(width: nil, height: height, content: frame(width: CGFloat(width)))
  }

  /// `.aspectRatio(r)`: the height is the width over `r` (React Native's `aspectRatio`).
  public func bloomAspectRatio(_ ratio: Double) -> some View {
    BloomAspectRatioLayout(ratio: ratio) { self }
  }

  /// The universal glass modifier emitted by the language. The same native material
  /// pipeline as Surface and Button handles transparency and contrast.
  public func bloomGlass(_ kind: BloomGlassKind = .regular) -> some View {
    modifier(ViewGlass(kind: kind))
  }

  /// `.blur(radius)`: the view's own pixels blurred by a Gaussian of `radius` points (a photo's blurred bands beside a reel), as the web's
  /// `filter: blur()` and Compose's `Modifier.blur` draw it; 0 draws it sharp.
  public func bloomBlur(_ radius: Double) -> some View {
    blur(radius: CGFloat(max(0, radius)))
  }

  /// `.blur()`: the view floats over the content as an island, on Bloom's glass in a capsule (Android's `bloomBlur()`,
  /// the window's lens; the web's `BlurIsland`).
  public func bloomBlur() -> some View {
    bloomMaterial(.glass(), in: Capsule())
  }

  /// `.corner(.lg)`: a radius, circular as React Native draws it (`.cornerCurve(.smooth)`
  /// is continuous).
  public func bloomCorner(_ corner: Tokens.Corner) -> some View {
    bloomCorner(corner.value ?? 0)
  }

  /// `.corner("15")`: points. A border inside it follows the radius (`.border(…).corner(…)`).
  public func bloomCorner(_ points: Double) -> some View {
    environment(\.bloomCornerRadius, points)
      .clipShape(RoundedRectangle(cornerRadius: CGFloat(points), style: .circular))
  }

  /// `.corner(.sm, .bottomLeading)`: the radius on those corners only (a side names its two), the others square.
  public func bloomCorner(_ corner: Tokens.Corner, _ side: Tokens.CornerSide) -> some View {
    bloomCorner(corner.value ?? 0, side)
  }

  /// `.corner("15", .top)`: points on those corners only.
  public func bloomCorner(_ points: Double, _ side: Tokens.CornerSide) -> some View {
    let r = CGFloat(points)
    let (tl, tr, bl, br): (Bool, Bool, Bool, Bool) = switch side {
    case .all: (true, true, true, true)
    case .top: (true, true, false, false)
    case .bottom: (false, false, true, true)
    case .leading, .left: (true, false, true, false)
    case .trailing, .right: (false, true, false, true)
    case .topLeading, .topLeft: (true, false, false, false)
    case .topTrailing, .topRight: (false, true, false, false)
    case .bottomLeading, .bottomLeft: (false, false, true, false)
    case .bottomTrailing, .bottomRight: (false, false, false, true)
    }
    return clipShape(UnevenRoundedRectangle(
      topLeadingRadius: tl ? r : 0, bottomLeadingRadius: bl ? r : 0, bottomTrailingRadius: br ? r : 0,
      topTrailingRadius: tr ? r : 0, style: .circular))
  }

  /// `.corner(…).clipped(false)`: the border and glass still follow the corner. The fill and press draw
  /// their own rounded shapes so content such as a destination badge can extend beyond them.
  public func bloomUnclippedCorners(_ layers: [BloomCornerLayer]) -> some View {
    environment(\.bloomCornerRadius, layers.map(\.points).max() ?? 0)
  }

  /// A view's several `.corner`s as one shape, set corner by corner, a later side over an earlier one (`.corner(.xl).corner(.xs, .topTrailing)`:
  /// a chat's bubble in a run, round outside and tight where it meets its neighbours).
  public func bloomCorners(_ layers: [BloomCornerLayer]) -> some View {
    var tl = 0.0, tr = 0.0, bl = 0.0, br = 0.0
    for layer in layers {
      switch layer.side {
      case .all: (tl, tr, bl, br) = (layer.points, layer.points, layer.points, layer.points)
      case .top: (tl, tr) = (layer.points, layer.points)
      case .bottom: (bl, br) = (layer.points, layer.points)
      case .leading, .left: (tl, bl) = (layer.points, layer.points)
      case .trailing, .right: (tr, br) = (layer.points, layer.points)
      case .topLeading, .topLeft: tl = layer.points
      case .topTrailing, .topRight: tr = layer.points
      case .bottomLeading, .bottomLeft: bl = layer.points
      case .bottomTrailing, .bottomRight: br = layer.points
      }
    }
    return environment(\.bloomCornerRadius, max(max(tl, tr), max(bl, br)))
      .clipShape(UnevenRoundedRectangle(
        topLeadingRadius: CGFloat(tl), bottomLeadingRadius: CGFloat(bl), bottomTrailingRadius: CGFloat(br),
        topTrailingRadius: CGFloat(tr), style: .circular))
  }

  /// `.border(.border, .hairline)`, `.border(.border, .hairline, .bottom)`: a line in a colour
  /// role, inside the view's bounds (React Native's border), round with the view's corner.
  public func bloomBorder(_ color: BloomColor, _ width: Tokens.BorderWidth = .hairline, _ edge: Tokens.BorderEdge = .all) -> some View {
    modifier(BorderPaint(color: color, points: width.value, edge: edge))
  }

  public func bloomBorder(_ color: BloomColor, _ points: Double, _ edge: Tokens.BorderEdge = .all) -> some View {
    modifier(BorderPaint(color: color, points: points, edge: edge))
  }

  /// `.border(.border, .thin).borderStyle(.dashed)`: the line of the view's own `.border`, dashed or dotted, as Android's and the DOM's
  /// (React Native's drawable): dashes three widths long with three-width gaps, dots one width with one-width gaps. It reaches the
  /// border written before it on the view, never a border of the views inside it.
  public func bloomBorderStyle(_ style: Tokens.BorderStyle) -> some View {
    environment(\.bloomBorderStyle, style)
  }

  /// `.offset(x: -16)`: moved where it is drawn, its room kept.
  public func bloomOffset(x: Double = 0, y: Double = 0) -> some View { offset(x: CGFloat(x), y: CGFloat(y)) }

  /// `.frame(maxWidth: 420)`: bounds on the view's size.
  @ViewBuilder public func bloomFrame(minWidth: Double? = nil, maxWidth: Double? = nil, minHeight: Double? = nil, maxHeight: Double? = nil) -> some View {
    let minimum = frame(minWidth: minWidth.map(CGFloat.init(_:)), minHeight: minHeight.map(CGFloat.init(_:)))
    if maxWidth != nil || maxHeight != nil {
      BloomMaximumSize(width: maxWidth, height: maxHeight) { minimum }
    } else {
      minimum
    }
  }

  /// `.frame(minHeight: .full)`: at least the space offered (a screen's height), taller when the content is (a frame
  /// whose minimum is unset and whose maximum is infinite is the larger of the offer and the content); a spacing token
  /// is that many points.
  public func bloomFrame(minWidth: Tokens.Length? = nil, minHeight: Tokens.Length? = nil) -> some View {
    frame(
      minWidth: minWidth?.framePoints, maxWidth: minWidth?.isFull == true ? .infinity : nil,
      minHeight: minHeight?.framePoints, maxHeight: minHeight?.isFull == true ? .infinity : nil,
      alignment: .topLeading)
      .bloomFractionBounds(minWidth: minWidth?.partialFraction, minHeight: minHeight?.partialFraction)
  }

  public func bloomRotation(_ token: Tokens.Rotation, anchor: Tokens.Anchor = .center) -> some View { rotationEffect(.degrees(token.value), anchor: anchor.unitPoint) }
  public func bloomRotation(_ degrees: Double, anchor: Tokens.Anchor = .center) -> some View { rotationEffect(.degrees(degrees), anchor: anchor.unitPoint) }

  /// `.rotation3DEffect(.degrees(48), axis: (x: 0, y: 1, z: 0), anchor: .leading, perspective: 850)`: the view turned in depth
  /// about its anchor, its layout the unturned one's ([Turn3DEffect]). Bloom's perspective is the eye's distance from the view in
  /// points (CSS's `perspective()`, Compose's camera), not SwiftUI's ratio of the view's size; with none the turn is flat.
  public func bloomRotation3DEffect(
    _ angle: Angle, axis: (x: CGFloat, y: CGFloat, z: CGFloat), anchor: Tokens.Anchor = .center, perspective: Double? = nil
  ) -> some View {
    modifier(
      Turn3DEffect(
        degrees: angle.degrees, axis: Turn3DEffect.Axis(x: axis.x, y: axis.y, z: axis.z), anchor: anchor.unitPoint,
        perspective: perspective))
  }

  /// `.role(…)` whose role is known only as the view draws (`.role(row.openable ? .button : .none)`): the same traits
  /// the compiler writes for a written role. VoiceOver has no alert, tab or radio of its own: an alert is read as one
  /// element, a tab, radio or option is a button (its selection is the state's), a tab list is a tab bar.
  public func bloomRole(_ role: String) -> some View {
    modifier(BloomRole(role: role))
  }

  public func bloomLiveRegion(_ policy: Tokens.LiveRegion) -> some View {
    environment(\.bloomLiveRegion, policy)
  }

  public func bloomOpacity(_ opacity: Double) -> some View { self.opacity(opacity) }

  public func bloomOpacity(_ opacity: Tokens.Opacity) -> some View { self.opacity(opacity.value) }

  /// `.background(.card)`: a colour role behind the view.
  public func bloomBackground(_ color: BloomColor) -> some View {
    modifier(RoleBackground(color: color))
  }

  /// A rounded fill behind a view that draws past its bounds.
  public func bloomBackground(_ color: BloomColor, corners: [BloomCornerLayer]) -> some View {
    background { SwiftUI.Color.clear.bloomBackground(color).bloomCorners(corners) }
  }

  @_disfavoredOverload public func bloomBackground(_ role: Tokens.ColorRole, corners: [BloomCornerLayer]) -> some View {
    bloomBackground(BloomColor(stringLiteral: role.rawValue), corners: corners)
  }

  /// `.onPress { … }` on a view that is not a control: a plain press (no haptic). With `.interactionStates(true)` (a row) it lights the
  /// view with Bloom's state layer (`docs/interaction-states.mdx`): the wash under an iPad's pointer, the pressed wash while a finger is
  /// down, in the view's corner.
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> BloomPressTarget<Self> {
    BloomPressTarget(label: self, tap: action, hold: nil)
  }

  /// `.interactionStates(…)` on a view whose press is not Bloom's state layer (a text's, a node's own): nothing to give or take away.
  public func bloomInteractionStates(_ on: Bool = true) -> some View { self }

  /// `.mediaCardHover()`: a media card's hover is the web's (a mouse's bleeding fill, `docs/interaction-states.mdx`); SwiftUI draws none.
  public func bloomMediaCardHover(_ on: Bool = true) -> some View { self }

  /// `.mouseDrags(false)`: a pointer's press stays a click; SwiftUI's drag gestures take no pointer kind, so it draws as it is.
  public func bloomMouseDrags(_ on: Bool = true) -> some View { self }

  /// The corner the compiler hands a press (`BloomPressTarget.bloomPressCorners`); a press of a node's own draws its own shape.
  public func bloomPressCorners(_ layers: [BloomCornerLayer]) -> some View { self }

  @ViewBuilder public func bloomOnLongPress(_ action: (@MainActor () -> Void)?) -> some View {
    if let action { onLongPressGesture(perform: action) } else { self }
  }

  /// `.accessibilityAction("Refresh") { … }`: an action VoiceOver offers by its name (its actions rotor), beside the view's
  /// press; each of a chain is one more, and a `none` name offers none.
  @ViewBuilder public func bloomAccessibilityAction(_ name: String?, _ action: @escaping @MainActor () -> Void) -> some View {
    if let name, !name.isEmpty { accessibilityAction(named: name) { action() } } else { self }
  }


}

/// A maximum only constrains the proposal. A short child keeps its ideal width on an
/// unspecified axis, while a long one wraps at the limit, as Yoga's maxWidth does.
private struct BloomMaximumSize: Layout {
  let width: Double?
  let height: Double?

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let child = subviews.first else { return .zero }
    let ideal = child.sizeThatFits(proposal)
    let limited = ProposedViewSize(
      width: width.map { min(max(0, CGFloat($0)), proposal.width ?? ideal.width) } ?? proposal.width,
      height: height.map { min(max(0, CGFloat($0)), proposal.height ?? ideal.height) } ?? proposal.height)
    let measured = child.sizeThatFits(limited)
    return CGSize(width: min(measured.width, width.map { max(0, CGFloat($0)) } ?? .infinity),
                  height: min(measured.height, height.map { max(0, CGFloat($0)) } ?? .infinity))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(bounds.size))
  }
}

/// Keep tap, hold, double tap and VoiceOver activation on the same hit area.
public struct BloomPressTarget<Label: View>: View {
  let label: Label
  let tap: @MainActor () -> Void
  var hold: (@MainActor () -> Void)?
  /// The state layer (`docs/interaction-states.mdx`): drawn only for a surface whose role takes one (`.interactionStates(true)`: a
  /// custom row, a sidebar row; a list row's own), in the view's corner. A view with only `.onPress` draws none, as React Native's
  /// `Pressable` drew nothing of its own.
  var states = false
  var corners: [BloomCornerLayer] = []
  var double: (@MainActor ((x: Double, y: Double)) -> Void)? = nil

  public func bloomOnLongPress(_ action: (@MainActor () -> Void)?) -> Self {
    var target = self
    target.hold = action
    return target
  }

  /// The single tap waits for the double tap to fail. VoiceOver activation still presses the target.
  public func bloomOnDoubleTap(_ action: @escaping @MainActor () -> Void) -> Self {
    bloomOnDoubleTap { _ in action() }
  }

  public func bloomOnDoubleTap(_ action: @escaping @MainActor ((x: Double, y: Double)) -> Void) -> Self {
    var target = self
    target.double = action
    return target
  }

  /// `.interactionStates(true)`: the press draws the state layer (a row); `false`, none, even where a role gives one (a media tile that
  /// previews itself). The system's focus stays.
  public func bloomInteractionStates(_ on: Bool = true) -> Self {
    var target = self
    target.states = on
    return target
  }

  /// The view's corner, which the compiler hands the press whatever the order it is written in: the state layer is drawn in it.
  public func bloomPressCorners(_ layers: [BloomCornerLayer]) -> Self {
    var target = self
    target.corners = layers
    return target
  }

  private var shape: UnevenRoundedRectangle {
    var tl = 0.0, tr = 0.0, bl = 0.0, br = 0.0
    for layer in corners {
      switch layer.side {
      case .all: (tl, tr, bl, br) = (layer.points, layer.points, layer.points, layer.points)
      case .top: (tl, tr) = (layer.points, layer.points)
      case .bottom: (bl, br) = (layer.points, layer.points)
      case .leading, .left: (tl, bl) = (layer.points, layer.points)
      case .trailing, .right: (tr, br) = (layer.points, layer.points)
      case .topLeading, .topLeft: tl = layer.points
      case .topTrailing, .topRight: tr = layer.points
      case .bottomLeading, .bottomLeft: bl = layer.points
      case .bottomTrailing, .bottomRight: br = layer.points
      }
    }
    return UnevenRoundedRectangle(
      topLeadingRadius: CGFloat(tl), bottomLeadingRadius: CGFloat(bl), bottomTrailingRadius: CGFloat(br),
      topTrailingRadius: CGFloat(tr), style: .circular)
  }

  @ViewBuilder public var body: some View {
    if let double {
      // Two gestures of their own, the double tap first: the pointer's wash alone, as a hold's.
      label.contentShape(Rectangle())
        .gesture(bloomDoubleTapGesture(double).exclusively(before: TapGesture().onEnded { tap() }))
        .bloomOnLongPress(hold)
        .modifier(StateLayer(on: states, pressed: false, shape: shape))
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { tap() }
        .bloomControlFrame()
    } else if let hold {
      // A tap and a hold are gestures of their own, not a Button's: the pointer's wash alone.
      interactiveLabel(hold: hold)
        .modifier(StateLayer(on: states, pressed: false, shape: shape))
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { tap() }
        .bloomControlFrame()
    } else {
      label.bloomPress(.flat, in: shape, stateLayer: states, action: tap)
    }
  }

  @ViewBuilder private func interactiveLabel(hold: @escaping @MainActor () -> Void) -> some View {
    #if os(iOS)
    // UIKit's recognizers lie over the label, so the controls inside it (a post's like, its ⋯, a Follow) say where they are and the
    // press lets a touch on one through to it (`NestedPress.swift`): the row neither taps nor holds for it.
    label.contentShape(Rectangle()).overlayPreferenceValue(BloomControlFrames.self) { anchors in
      GeometryReader { proxy in
        BloomTouchPress(tap: tap, hold: hold, controls: anchors.map { proxy[$0] })
      }
    }
    #else
    label.contentShape(Rectangle())
      .gesture(LongPressGesture().exclusively(before: TapGesture()).onEnded { value in
        switch value {
        case .first: hold()
        case .second: tap()
        }
      })
    #endif
  }
}

#if os(iOS)
/// One hit surface for a dual-action region. UIKit arbitrates these recognizers against
/// the enclosing scroll view's pan, and only permits a tap once the hold has failed.
private struct BloomTouchPress: UIViewRepresentable {
  let tap: @MainActor () -> Void
  let hold: @MainActor () -> Void
  /// The Bloom controls inside the label, in this view's space: a touch on one is the control's (`NestedPress.swift`).
  var controls: [CGRect] = []

  /// The press's surface: every point of the label but its controls', which UIKit then hands to the SwiftUI under it.
  final class Surface: UIView {
    var controls: [CGRect] = []
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
      super.point(inside: point, with: event) && !controls.contains { $0.contains(point) }
    }
  }

  func makeUIView(context: Context) -> Surface {
    let view = Surface()
    view.accessibilityElementsHidden = true
    let press = UILongPressGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.held(_:)))
    let click = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.tapped))
    click.require(toFail: press)
    view.addGestureRecognizer(press)
    view.addGestureRecognizer(click)
    return view
  }

  func updateUIView(_ view: Surface, context: Context) {
    view.controls = controls
    context.coordinator.actions = self
    view.isUserInteractionEnabled = context.environment.isEnabled
  }

  func makeCoordinator() -> Coordinator { Coordinator(self) }

  @MainActor final class Coordinator: NSObject {
    var actions: BloomTouchPress
    init(_ actions: BloomTouchPress) { self.actions = actions }
    @objc func held(_ press: UILongPressGestureRecognizer) {
      if press.state == .began { actions.hold() }
    }
    @objc func tapped() { actions.tap() }
  }
}
#endif

public struct FrameHost<Content: View>: View {
  let width: Tokens.Length?
  let height: Tokens.Length?
  let content: Content

  private var flex: BloomFlex {
    var value = BloomFlex()
    value.fullWidth = width?.isFull == true
    value.fullHeight = height?.isFull == true
    value.widthShare = width?.partialFraction
    value.heightShare = height?.partialFraction
    return value
  }

  /// A custom Layout is a new layout-value boundary. The surrounding flexbox still
  /// needs the percentage axes to propose the final width before deriving the height.
  public func bloomAspectRatio(_ ratio: Double) -> some View {
    BloomAspectRatioLayout(ratio: ratio) { self }
      .layoutValue(key: BloomFlexKey.self, value: flex)
  }

  /// Points are the frame's, all of the parent fills it, a share of it is that share of what the parent offers
  /// (`FractionFrameLayout`), and `fit` and `auto` leave the axis to the content.
  public var body: some View {
    content
      .frame(
        width: width?.framePoints, height: height?.framePoints)
      .frame(
        maxWidth: width?.isFull == true ? .infinity : nil,
        maxHeight: height?.isFull == true ? .infinity : nil)
      .bloomFractionFrame(width: width?.partialFraction, height: height?.partialFraction)
      .layoutValue(key: BloomFlexKey.self, value: flex)
  }
}

extension Tokens.Length {
  /// Its points where a frame reads it; `nil` for a share, `fit` and `auto`, which are not a fixed length.
  var framePoints: CGFloat? {
    if case .points(let p) = measure { return CGFloat(p) }
    return nil
  }
}

struct InButtonGroupKey: EnvironmentKey {
  static let defaultValue = false
}

extension EnvironmentValues {
  /// `@Environment(\.isInButtonGroup)`: whether the view is drawn inside a `ButtonGroup` (one capsule, each button its
  /// segment). SwiftUI draws no `ButtonGroup` yet, so nothing sets it and it reads `false`.
  public var isInButtonGroup: Bool {
    get { self[InButtonGroupKey.self] }
    set { self[InButtonGroupKey.self] = newValue }
  }
}

struct CornerRadiusKey: EnvironmentKey {
  static let defaultValue: Double? = nil
}

extension EnvironmentValues {
  /// The radius of the `.corner` around the view: what a border inside it follows.
  public var bloomCornerRadius: Double {
    get { self[CornerRadiusKey.self] ?? 0 }
    set { self[CornerRadiusKey.self] = newValue }
  }

  fileprivate var explicitCornerRadius: Double? { self[CornerRadiusKey.self] }
}

private struct ViewGlass: ViewModifier {
  let kind: BloomGlassKind
  @Environment(\.explicitCornerRadius) private var radius

  @ViewBuilder func body(content: Content) -> some View {
    if let radius {
      content.bloomMaterial(.glass(kind), in: RoundedRectangle(cornerRadius: CGFloat(radius), style: .circular))
    } else {
      content.bloomMaterial(.glass(kind), in: Capsule())
    }
  }
}

struct BorderPaint: ViewModifier {
  let color: BloomColor
  let points: Double?
  let edge: Tokens.BorderEdge
  /// The view's own `.borderStyle`, written after its `.border` (outside it): the views inside draw their own borders solid.
  @Environment(\.bloomBorderStyle) private var style
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomCornerRadius) private var radius
  @Environment(\.displayScale) private var scale
  @Environment(\.layoutDirection) private var direction

  func body(content: Content) -> some View {
    // `hairline` is React Native's `StyleSheet.hairlineWidth`: one device pixel.
    let w = max(0, CGFloat(points ?? Double(1 / scale)))
    let ink = palette.color(color)
    let line = StrokeStyle(lineWidth: w, dash: Self.dash(style, w))
    return content.environment(\.bloomBorderStyle, .solid).overlay {
      Group {
        switch edge {
        case .all:
          RoundedRectangle(cornerRadius: CGFloat(radius), style: .circular).inset(by: w / 2).stroke(ink, style: line)
        case .top, .bottom:
          BorderLine(vertical: false).stroke(ink, style: line).frame(height: w).frame(maxHeight: .infinity, alignment: edge == .top ? .top : .bottom)
        default:
          let leading = edge == .leading || (edge == .left) == (direction == .leftToRight)
          BorderLine(vertical: true).stroke(ink, style: line).frame(width: w).frame(maxWidth: .infinity, alignment: leading ? .leading : .trailing)
        }
      }
      .modifier(BloomPaintMotion(ink: ink))
    }
  }

  /// A line's dashes, as Android's (`BorderStyle.pathEffect`): none solid, three widths and three for dashes, one and one for dots.
  static func dash(_ style: Tokens.BorderStyle, _ width: CGFloat) -> [CGFloat] {
    switch style {
    case .solid: []
    case .dashed: [width * 3, width * 3]
    case .dotted: [width, width]
    }
  }
}

/// One side's border as a line down its middle (stroked to its width), so a dashed or dotted side is dashed as the whole box is.
struct BorderLine: Shape {
  let vertical: Bool
  func path(in rect: CGRect) -> Path {
    var path = Path()
    if vertical {
      path.move(to: CGPoint(x: rect.midX, y: rect.minY))
      path.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
    } else {
      path.move(to: CGPoint(x: rect.minX, y: rect.midY))
      path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
    }
    return path
  }
}

private struct AnimatePaintKey: EnvironmentKey {
  static let defaultValue = false
}

extension EnvironmentValues {
  var bloomAnimatesColors: Bool {
    get { self[AnimatePaintKey.self] }
    set { self[AnimatePaintKey.self] = newValue }
  }
}

/// Only the paint participates in the animation the app has supplied.
/// Never attach a default animation to the surrounding layout or scroll view.
struct BloomPaintMotion: ViewModifier {
  let ink: SwiftUI.Color
  @Environment(\.bloomAnimatesColors) private var enabled
  @Environment(\.accessibilityReduceMotion) private var reduced

  func body(content: Content) -> some View {
    content.transaction(value: ink) { transaction in
      if reduced || !enabled { transaction.animation = nil }
    }
  }
}

struct RoleBackground: ViewModifier {
  let color: BloomColor
  @Environment(\.bloomPalette) private var palette
  func body(content: Content) -> some View {
    let ink = palette.color(color)
    content.background { ink.modifier(BloomPaintMotion(ink: ink)) }
  }
}

struct ControlSizeKey: EnvironmentKey {
  static let defaultValue: Tokens.ControlSize = .md
}

struct ButtonStyleKey: EnvironmentKey {
  static let defaultValue: Tokens.ButtonStyle = .solid
}

struct BorderStyleKey: EnvironmentKey {
  static let defaultValue: Tokens.BorderStyle = .solid
}

extension EnvironmentValues {
  /// The line of a view's own `.border` (`.borderStyle`), read by `BorderPaint`.
  public var bloomBorderStyle: Tokens.BorderStyle {
    get { self[BorderStyleKey.self] }
    set { self[BorderStyleKey.self] = newValue }
  }

  /// Bloom's built-in `\.controlSize` (SwiftUI's own is another type).
  public var bloomControlSize: Tokens.ControlSize {
    get { self[ControlSizeKey.self] }
    set { self[ControlSizeKey.self] = newValue }
  }

  /// Bloom's built-in `\.buttonStyle`.
  public var bloomButtonStyle: Tokens.ButtonStyle {
    get { self[ButtonStyleKey.self] }
    set { self[ButtonStyleKey.self] = newValue }
  }

  /// Bloom's built-in `\.disabled`.
  public var bloomDisabled: Bool { !isEnabled }
}

/// React Native's `aspectRatio`: given a width, the height is `width / ratio`; given only a
/// height, the width is `height × ratio`; given neither, nothing (0 × 0, as an unsized
/// image is in React Native).
public struct BloomAspectRatioLayout: Layout {
  public let ratio: Double

  public func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let r = CGFloat(ratio > 0 ? ratio : 1)
    if let w = proposal.width, w.isFinite { return CGSize(width: w, height: w / r) }
    if let h = proposal.height, h.isFinite { return CGSize(width: h * r, height: h) }
    return .zero
  }

  public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    for child in subviews {
      child.place(at: CGPoint(x: bounds.minX, y: bounds.minY), anchor: .topLeading, proposal: ProposedViewSize(bounds.size))
    }
  }
}
#endif

#if canImport(SwiftUI)
/// `bloomRole(_:)`: a role's traits, chosen as the view draws.
struct BloomRole: ViewModifier {
  let role: String

  func body(content: Content) -> some View {
    switch role {
    case "button", "tab", "radio", "option", "menuitem":
      content.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    case "imagebutton":
      content.accessibilityElement(children: .combine).accessibilityAddTraits([.isImage, .isButton])
    case "link": content.accessibilityElement(children: .combine).accessibilityAddTraits(.isLink)
    case "checkbox", "switch": content.accessibilityElement(children: .combine).accessibilityAddTraits(.isToggle)
    case "header": content.accessibilityAddTraits(.isHeader)
    case "image": content.accessibilityAddTraits(.isImage)
    case "text": content.accessibilityAddTraits(.isStaticText)
    case "summary": content.accessibilityAddTraits(.isSummaryElement)
    case "progressbar": content.accessibilityElement(children: .combine).accessibilityAddTraits(.updatesFrequently)
    case "alert": content.accessibilityElement(children: .combine)
    case "tablist": content.accessibilityElement(children: .contain).accessibilityAddTraits(.isTabBar)
    case "list", "listbox", "radiogroup", "region", "navigation", "group", "menu": content.accessibilityElement(children: .contain)
    default: content
    }
  }
}

/// A turn in depth (`.rotation3DEffect`): `degrees` about `axis`, about `anchor`, seen from `perspective` points in front of the
/// anchor (none: a flat turn). The projection is CSS's `perspective(p) rotate3d(…)` about the transform origin: the anchor moved to
/// the origin, turned (a positive turn about y takes the trailing edge away from the eye), foreshortened by the eye's distance and
/// moved back. Animatable in its angle, so an `.animation` turns it as it moves the view.
struct Turn3DEffect: GeometryEffect {
  struct Axis: Equatable, Sendable {
    var x: CGFloat
    var y: CGFloat
    var z: CGFloat
  }

  var degrees: Double
  var axis: Axis
  var anchor: UnitPoint
  var perspective: Double?

  var animatableData: Double {
    get { degrees }
    set { degrees = newValue }
  }

  func effectValue(size: CGSize) -> ProjectionTransform {
    ProjectionTransform(transform(size: size))
  }

  /// The view's transform at `size`, row vectors (Core Animation's): each step concatenated after the one before.
  func transform(size: CGSize) -> CATransform3D {
    let x = anchor.x * size.width
    let y = anchor.y * size.height
    var m = CATransform3DMakeTranslation(-x, -y, 0)
    m = CATransform3DConcat(m, CATransform3DMakeRotation(degrees * .pi / 180, axis.x, axis.y, axis.z))
    if let perspective, perspective > 0 {
      var eye = CATransform3DIdentity
      eye.m34 = -1 / perspective
      m = CATransform3DConcat(m, eye)
    }
    return CATransform3DConcat(m, CATransform3DMakeTranslation(x, y, 0))
  }
}

#endif

/// One `.corner` of a view with several (`bloomCorners`): its radius and the corners its side names.
public struct BloomCornerLayer {
  public let points: Double
  public let side: Tokens.CornerSide

  public init(_ corner: Tokens.Corner, _ side: Tokens.CornerSide = .all) {
    self.points = corner.value ?? 0
    self.side = side
  }

  public init(_ points: Double, _ side: Tokens.CornerSide = .all) {
    self.points = points
    self.side = side
  }
}
