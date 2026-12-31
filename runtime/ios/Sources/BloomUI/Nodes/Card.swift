// `Card`: Bloom's card surface as Android draws it (runtime/android/so/oxy/bloom/ui/Card.kt): the card colour on its solid
// material (`plain` none), an edge by style, its corner, and its content a column (stretched) or a row, `spacing` apart, the
// caller's padding inside it.
#if canImport(SwiftUI)
import SwiftUI

extension Tokens.CardRadius {
  /// The corner in points: the corner scale's, the card's rung (20) for `panel` and `concentric` (`panel` is 20 on a phone,
  /// `concentric` the web's).
  var cardPoints: CGFloat {
    switch self {
    case .panel, .concentric: 20
    default: CGFloat(Tokens.Corner(rawValue: rawValue)?.value ?? 20)
    }
  }
}

/// `Card(…)`: the card colour on the solid material, painted in its corner (`radius`, 20 by default). The style's defaults:
/// `solid` raises it (a hairline edge: Bloom draws no shadow), `outline` a 1 pt edge in the border colour, `subtle` and `plain`
/// neither (`plain` has no fill); `.outline()` and `.elevation()` override them (hairline one pixel, thin 1, medium 2).
/// `.padding` on the card is inside it (React Native's style). `.clipped()` clips the content to the corner. The content is a
/// column (stretched) or, with `.axis(.horizontal)`, a row (top-aligned), `spacing` apart. Only the neutral tone is drawn.
public struct Card: View {
  let content: AnyView
  var appearance: Tokens.Appearance = .solid
  var tone: Tokens.Tone?
  var corner: CGFloat = 20
  var raise: Tokens.CardElevation?
  var border: Tokens.CardBorder?
  var clips = false
  var isPinned = false
  var isDisabled = false
  var direction: Tokens.Axis = .vertical
  var gap: Double = 0
  var alignment: Tokens.Alignment?
  var justification: Tokens.Justify = .start
  var inset = EdgeInsets()
  @Environment(\.bloomPalette) private var palette
  @Environment(\.displayScale) private var displayScale

  public init<Content: View>(@ViewBuilder content: () -> Content) {
    self.content = AnyView(content())
  }

  /// `Card(VStack { … })`.
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    content = feedbackChildren(first, repeat each rest)
  }

  /// The edge drawn: its own, else the style's (`outline` thin).
  var resolvedBorder: Tokens.CardBorder { border ?? (appearance == .outline ? .thin : Tokens.CardBorder.none) }
  /// The raise: its own, else the style's (`solid` raised).
  var resolvedElevation: Tokens.CardElevation { raise ?? (appearance == .solid ? .s : Tokens.CardElevation.none) }

  /// The edge's width in points, `nil` for none; a raised card without an edge is set off by the hairline.
  func edgeWidth(scale: CGFloat) -> CGFloat? {
    let hairline = 1 / max(scale, 1)
    switch resolvedBorder {
    case .none: return resolvedElevation != .none ? hairline : nil
    case .hairline: return hairline
    case .thin: return 1
    case .medium: return 2
    }
  }

  @ViewBuilder private var stack: some View {
    if direction == .horizontal {
      HStack(alignment: alignment ?? .start, spacing: gap) { content }.justify(justification)
    } else {
      VStack(alignment: alignment ?? .stretch, spacing: gap) { content }.justify(justification)
    }
  }

  @ViewBuilder private func clippedIfAsked<V: View>(_ view: V, _ shape: RoundedRectangle) -> some View {
    if clips { view.clipShape(shape) } else { view }
  }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: corner, style: .circular)
    let width = edgeWidth(scale: displayScale)
    clippedIfAsked(stack.padding(inset), shape)
      .environment(\.bloomPalette, appearance == .plain ? palette : palette.onSurface(palette.rgba(.raisedFill)))
      .bloomMaterial(appearance == .plain ? .flat : .solid(.raisedFill), in: shape)
      .overlay { if let width { shape.strokeBorder(palette.color(BloomColor(.border)), lineWidth: width) } }
      .disabled(isDisabled)
  }

  public func style(_ value: Tokens.Appearance) -> Self { var c = self; c.appearance = value; return c }
  public func tint(_ value: Tokens.Tone) -> Self { var c = self; c.tone = value; return c }
  public func radius(_ value: Tokens.CardRadius) -> Self { var c = self; c.corner = value.cardPoints; return c }
  public func radius(_ points: Double) -> Self { var c = self; c.corner = CGFloat(points); return c }
  public func elevation(_ value: Tokens.CardElevation) -> Self { var c = self; c.raise = value; return c }
  public func outline(_ value: Tokens.CardBorder) -> Self { var c = self; c.border = value; return c }
  public func bloomClipped(_ value: Bool = true) -> Self { var c = self; c.clips = value; return c }
  public func pinned(_ value: Bool = true) -> Self { var c = self; c.isPinned = value; return c }
  public func bloomDisabled(_ value: Bool = true) -> Self { var c = self; c.isDisabled = value; return c }
  public func axis(_ value: Tokens.Axis) -> Self { var c = self; c.direction = value; return c }
  public func spacing(_ value: Tokens.Space) -> Self { var c = self; c.gap = value.value; return c }
  public func spacing(_ points: Double) -> Self { var c = self; c.gap = points; return c }
  public func align(_ value: Tokens.Alignment) -> Self { var c = self; c.alignment = value; return c }
  public func justify(_ value: Tokens.Justify) -> Self { var c = self; c.justification = value; return c }

  // The caller's padding is inside the card, as React Native's style and Android's `contentModifier` put it.
  public func bloomPadding(_ edge: Tokens.Edge = .all, _ space: Tokens.Padding) -> Self { padded(edge, space.points) }
  public func bloomPadding(_ space: Tokens.Padding) -> Self { padded(.all, space.points) }
  public func bloomPadding(_ points: Double) -> Self { padded(.all, CGFloat(points)) }
  public func bloomPadding(_ edge: Tokens.Edge = .all, _ points: Double) -> Self { padded(edge, CGFloat(points)) }

  func padded(_ edge: Tokens.Edge, _ points: CGFloat) -> Self {
    var c = self
    let set = edge.set
    if set.contains(.top) { c.inset.top += points }
    if set.contains(.bottom) { c.inset.bottom += points }
    if set.contains(.leading) { c.inset.leading += points }
    if set.contains(.trailing) { c.inset.trailing += points }
    return c
  }
}

/// The card owns its surface. Each section owns only its content and inset.
public struct CardHeader: View {
  private let content: AnyView
  public init(@ViewBuilder content: () -> some View) { self.content = AnyView(content()) }
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    content = feedbackChildren(first, repeat each rest)
  }
  public var body: some View {
    VStack(alignment: .stretch, spacing: 0) { content }
      .padding(.horizontal, 16).padding(.top, 16).padding(.bottom, 8)
  }
}

public struct CardBody: View {
  private let content: AnyView
  public init(@ViewBuilder content: () -> some View) { self.content = AnyView(content()) }
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    content = feedbackChildren(first, repeat each rest)
  }
  public var body: some View {
    VStack(alignment: .stretch, spacing: 0) { content }
      .padding(.horizontal, 16).padding(.vertical, 8)
  }
}

public struct CardFooter: View {
  private let content: AnyView
  public init(@ViewBuilder content: () -> some View) { self.content = AnyView(content()) }
  public init<First: View, each Rest: View>(_ first: First, _ rest: repeat each Rest) {
    content = feedbackChildren(first, repeat each rest)
  }
  public var body: some View {
    HStack(alignment: .center, spacing: 8) { content }.justify(.end)
      .frame(maxWidth: .infinity, alignment: .trailing)
      .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 16)
  }
}

public struct CardTitle: View {
  private let label: Text
  private init(label: Text) { self.label = label }
  public init(_ title: String) {
    label = Text(title).bloomFont(17.0).bloomLeading(22.0).bloomWeight(.semibold)
  }
  public func lines(_ limit: Int) -> Self { Self(label: label.lines(limit)) }
  public var body: some View { label.accessibilityAddTraits(.isHeader) }
}

public struct CardDescription: View {
  private let label: Text
  private init(label: Text) { self.label = label }
  public init(_ description: String) {
    label = Text(description).bloomFont(14.0).bloomLeading(20.0).bloomWeight(.regular).bloomForeground(BloomColor(.muted))
  }
  public func lines(_ limit: Int) -> Self { Self(label: label.lines(limit)) }
  public var body: some View { label }
}
#endif
