// `ButtonGroup { … }`: Bloom's `Button.Group` (ADR 0015), ported from the Kotlin runtime (Chrome.kt's `ButtonGroup` and
// `GroupSegments`) and the DOM's `.bl-button-group`: Bloom Buttons side by side on one island of glass, a hairline between each
// two (60% of the island's height, the text colour at 14%, 20% in the dark). The group only arranges: each Button is the Button it
// is alone, at the control size where the group stands (`regular` unless `.size(…)` says), drawing no body of its own (the island
// is its body: the group hands its Buttons the `plain` style), a chosen one (`.selected`) on the theme's wash. The island is exactly
// that high, so a group of one is the Button alone. `\.isInButtonGroup` reads `true` inside it.
//
// - `.axis(.vertical)`: the segments stacked, the island as wide as the control size and the hairlines across;
// - `.dividers(false)`: no hairlines;
// - `.separated()`: individual button surfaces with the toolbar gap, no hairlines.
//
// In a system toolbar on iOS 26 the toolbar already draws one glass around a group of items, so the group draws no island there.
#if canImport(SwiftUI)
import SwiftUI

/// The group's numbers (Chrome.kt, the DOM's `.bl-button-group`).
public enum BloomButtonGroupMetrics {
  /// The hairline between two segments: 1 wide, 60% of the island's height.
  public static let dividerWidth = 1.0
  public static let dividerRatio = 0.6
  /// Its ink: the text colour at 14% (20% in the dark).
  public static func dividerOpacity(dark: Bool) -> Double { dark ? 0.2 : 0.14 }
  /// `.separated()`: the segments' gap.
  public static let separatedGap = 8.0

  /// The Button size a group of `size` stands at: Bloom's control rungs as a Button reads them from its surroundings (`md`, the
  /// default, is `regular`: 44 under touch).
  public static func buttonSize(_ size: Tokens.ControlSize) -> Tokens.ButtonSize {
    switch size {
    case .md: .regular
    case .xs: .xs
    case .sm: .sm
    case .lg: .lg
    case .xl: .xl
    }
  }

  static func resolvedSize(_ size: Tokens.ControlSize, grouped: Bool, explicit: Tokens.ButtonSize?) -> Tokens.ButtonSize {
    if !grouped, let explicit { return explicit }
    return buttonSize(size)
  }

  /// The island's height (its width when vertical): the Button scale's height at that size.
  public static func height(_ size: Tokens.ControlSize) -> Double {
    Double(Button<EmptyView>.metrics(for: buttonSize(size)).height)
  }
}

struct BloomInSystemToolbarKey: EnvironmentKey {
  static let defaultValue = false
}

private struct BloomPanelToolbarKey: EnvironmentKey {
  static let defaultValue = false
}

extension EnvironmentValues {
  /// A panel draws its own material but uses the same action size as a navigation bar.
  var bloomInPanelToolbar: Bool {
    get { self[BloomPanelToolbarKey.self] }
    set { self[BloomPanelToolbarKey.self] = newValue }
  }

  var bloomUsesToolbarSize: Bool {
    bloomInPanelToolbar || bloomInSystemToolbar || bloomFloatingBottomToolbarInput
  }

  /// Whether the view is an item of the system's navigation bar (a `TopToolbar`'s), which draws the glass around its items itself.
  var bloomInSystemToolbar: Bool {
    get { self[BloomInSystemToolbarKey.self] }
    set { self[BloomInSystemToolbarKey.self] = newValue }
  }
}

public struct ButtonGroup<Content: View>: View {
  var direction: Tokens.Axis = .horizontal
  var controlSize: Tokens.ControlSize?
  var showsDividers = true
  var isSeparated = false
  let content: Content
  @Environment(\.bloomControlSize) private var inheritedSize
  @Environment(\.bloomInSystemToolbar) private var inSystemToolbar
  @Environment(\.bloomUsesToolbarSize) private var inToolbar
  @Environment(\.bloomButtonStyle) private var inheritedStyle
  @Environment(\.bloomPalette) private var palette

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    let size = inToolbar ? .md : controlSize ?? inheritedSize
    let side = BloomButtonGroupMetrics.height(size)
    let island = !isSeparated && !systemGlass
    _VariadicView.Tree(BloomButtonGroupSegments(
      vertical: direction == .vertical,
      gap: isSeparated ? BloomButtonGroupMetrics.separatedGap : 0,
      hairline: showsDividers && !isSeparated && island ? hairline(side: side) : nil
    )) { content }
      .environment(\.isInButtonGroup, true)
      .environment(\.bloomButtonStyle, isSeparated ? inheritedStyle : .plain)
      .environment(\.bloomControlSize, size)
      .frame(width: direction == .vertical ? CGFloat(side) : nil, height: direction == .vertical ? nil : CGFloat(side))
      .modifier(BloomButtonGroupIsland(drawn: island))
      .accessibilityElement(children: .contain)
  }

  /// A system toolbar on iOS 26 draws the glass around its items.
  private var systemGlass: Bool {
    guard inSystemToolbar else { return false }
    if #available(iOS 26.0, macOS 26.0, *) { return true }
    return false
  }

  private func hairline(side: Double) -> AnyView {
    let ink = palette.color(BloomColor(.foreground, opacity: BloomButtonGroupMetrics.dividerOpacity(dark: palette.scheme == .dark)))
    let thin = CGFloat(BloomButtonGroupMetrics.dividerWidth)
    let long = CGFloat(side * BloomButtonGroupMetrics.dividerRatio)
    return AnyView(
      Rectangle()
        .fill(ink)
        .frame(width: direction == .vertical ? long : thin, height: direction == .vertical ? thin : long)
        .accessibilityHidden(true)
    )
  }

  /// `.axis(.vertical)`: the segments stacked.
  public func axis(_ axis: Tokens.Axis) -> Self { var g = self; g.direction = axis; return g }
  /// `.size(.lg)`: the control size the group's Buttons stand at.
  public func size(_ size: Tokens.ControlSize) -> Self { var g = self; g.controlSize = size; return g }
  /// `.dividers(false)`: no hairlines between the segments.
  public func dividers(_ value: Bool = true) -> Self { var g = self; g.showsDividers = value; return g }
  /// `.separated()`: individual button surfaces with the toolbar gap, no hairlines.
  public func separated(_ value: Bool = true) -> Self { var g = self; g.isSeparated = value; return g }
}

/// The segments in a row (or a column), a hairline between each two shown ones.
private struct BloomButtonGroupSegments: _VariadicView_MultiViewRoot {
  let vertical: Bool
  let gap: Double
  let hairline: AnyView?

  func body(children: _VariadicView.Children) -> some View {
    let first = children.first?.id
    if vertical {
      SwiftUI.VStack(spacing: CGFloat(gap)) { segments(children, first: first) }
    } else {
      SwiftUI.HStack(spacing: CGFloat(gap)) { segments(children, first: first) }
    }
  }

  @ViewBuilder private func segments(_ children: _VariadicView.Children, first: AnyHashable?) -> some View {
    ForEach(children) { child in
      if let hairline, child.id != first { hairline }
      child
    }
  }
}

/// The group's one island of glass, a capsule.
private struct BloomButtonGroupIsland: ViewModifier {
  let drawn: Bool

  func body(content: Content) -> some View {
    if drawn {
      content.bloomMaterial(.glass(.regular), in: Capsule())
    } else {
      content
    }
  }
}
#endif
