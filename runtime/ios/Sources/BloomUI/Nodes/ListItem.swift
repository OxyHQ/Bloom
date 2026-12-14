// `ListItem(title)`: Bloom's list row (src/list/ListItemBase.tsx), ported from the Kotlin runtime (ListItem.kt).
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// `ListItem.density`: the comfortable row (56) or the compact one (30).
public enum ListItemDensity: String, Sendable, CaseIterable, ExpressibleByStringLiteral {
  case comfortable
  case compact
  public init(stringLiteral value: String) { self = Self(rawValue: value) ?? .comfortable }
}

/// The row's numbers by density.
public enum BloomListItemMetrics {
  public static let radius = 28.0
  public static let prefixBox = 36.0
  public static let textGap = 2.0
  public static func minHeight(_ density: ListItemDensity) -> Double { density == .compact ? 30 : 56 }
  public static func paddingX(_ density: ListItemDensity) -> Double { density == .compact ? 6 : 10 }
  public static func gap(_ density: ListItemDensity) -> Double { density == .compact ? 8 : 10 }
  /// The selected fill: the text colour over the surface fill at 6%, 9% in the dark.
  public static func selectedAmount(dark: Bool) -> Double { dark ? 0.09 : 0.06 }
  /// `.supportingLines(.adaptive)`: three.
  public static let adaptiveLines = 3
}

/// `ListItem(title)`: a row of `prefix` (in a 36 box, not when compact), the text (the title in `body` medium, one line; a person's
/// `subtitle` in `body-2`, muted, one line; the `supporting` line in `body-2`, muted, 2 apart) or the caller's `content`, and `trailing`;
/// 10 apart, 10 across and 8 down, at least 56 tall (`compact`: 8 apart, 6 across, `compactPadding` down, 30 tall). The row is 28 round;
/// a press tints it with the selected fill, as `active` does; `disabled` dims it to half and takes no press. A hold
/// (`.onLongPress`) is one gesture with the press.
public struct ListItem: View {
  let title: String
  private var subtitleText: String?
  private var supportingText: String?
  private var supportingLineCount = 1
  private var prefixView: AnyView?
  private var trailingView: AnyView?
  private var contentView: AnyView?
  private var rowDensity: ListItemDensity = .comfortable
  private var compactPaddingPoints = 4.0
  private var isActive = false
  private var isDisabled = false
  private var accessibilityName: String?
  private var press: (@MainActor () -> Void)?
  private var hold: (@MainActor () -> Void)?
  @Environment(\.bloomPalette) private var palette

  public init(_ title: String = "") { self.title = title }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: CGFloat(BloomListItemMetrics.radius), style: .continuous)
    let selected = palette.rgba(.surfaceFill).mixed(with: palette.rgba(.foreground), BloomListItemMetrics.selectedAmount(dark: palette.scheme == .dark)).color
    let row = rowContent
      .frame(maxWidth: .infinity, minHeight: CGFloat(BloomListItemMetrics.minHeight(rowDensity)), alignment: .leading)
      .background { if isActive { shape.fill(selected) } }
      .contentShape(shape)
    Group {
      if press == nil && hold == nil {
        row.modifier(BloomListItemName(name: accessibilityName))
      } else if let hold, !isDisabled {
        // A list row takes the interaction states (`docs/interaction-states.mdx`).
        BloomPressTarget(label: row, tap: press ?? {}, hold: hold).bloomInteractionStates(true)
          .modifier(BloomListItemName(name: accessibilityName ?? title))
      } else {
        // The row's controls (its trailing Follow, its ⋯) are presses inside the row's (`BloomPressScope`): the row's fill stays off
        // while one is held, and a tap on one is that control's alone.
        BloomPressScopeHost(label: row) { inner, innerHeld in
          SwiftUI.Button(action: { press?() }) { inner }
            .buttonStyle(BloomListItemPress(shape: shape, fill: selected, innerHeld: innerHeld))
        }
        .modifier(BloomListItemName(name: accessibilityName ?? title))
      }
    }
    .opacity(isDisabled ? 0.5 : 1)
    .disabled(isDisabled)
    .bloomInertControl(isDisabled && (press != nil || hold != nil))
    .bloomControlFrame(press != nil || hold != nil)
    .accessibilityAddTraits(isActive ? [.isSelected] : [])
  }

  private var rowContent: some View {
    let compact = rowDensity == .compact
    return SwiftUI.HStack(spacing: CGFloat(BloomListItemMetrics.gap(rowDensity))) {
      if let prefixView {
        if compact {
          prefixView
        } else {
          prefixView.frame(minWidth: CGFloat(BloomListItemMetrics.prefixBox), minHeight: CGFloat(BloomListItemMetrics.prefixBox))
        }
      }
      Group {
        if let contentView {
          contentView
        } else {
          SwiftUI.VStack(alignment: .leading, spacing: CGFloat(BloomListItemMetrics.textGap)) {
            Text(title).lines(1).bloomFont(.body).bloomWeight(.medium).bloomForeground(BloomColor(.foreground))
            if let subtitleText, !subtitleText.isEmpty {
              Text(subtitleText).lines(1).bloomFont(.body2).bloomWeight(.regular).bloomForeground(BloomColor(.muted))
            }
            if let supportingText {
              Text(supportingText).lines(supportingLineCount).bloomFont(.body2).bloomWeight(.regular).bloomForeground(BloomColor(.muted))
            }
          }
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      if let trailingView { trailingView }
    }
    .padding(.horizontal, CGFloat(BloomListItemMetrics.paddingX(rowDensity)))
    .padding(.vertical, CGFloat(compact ? compactPaddingPoints : 8))
  }

  public func bloomSubtitle(_ text: String) -> Self { var r = self; r.subtitleText = text; return r }
  @_disfavoredOverload public func bloomSubtitle(_ text: String?) -> Self { var r = self; r.subtitleText = text; return r }
  public func subtitle(_ text: String) -> Self { bloomSubtitle(text) }
  public func supporting(_ text: String) -> Self { var r = self; r.supportingText = text; return r }
  public func supportingLines(_ count: Int) -> Self { var r = self; r.supportingLineCount = max(count, 1); return r }
  public func supportingLines(_ token: Tokens.SupportingLines) -> Self { supportingLines(BloomListItemMetrics.adaptiveLines) }
  public func prefix<V: View>(_ view: V) -> Self { var r = self; r.prefixView = AnyView(view); return r }
  public func prefix<V: View>(@ViewBuilder _ view: () -> V) -> Self { prefix(view()) }
  public func trailing<V: View>(_ view: V) -> Self { var r = self; r.trailingView = AnyView(view); return r }
  public func trailing<V: View>(@ViewBuilder _ view: () -> V) -> Self { trailing(view()) }
  public func content<V: View>(_ view: V) -> Self { var r = self; r.contentView = AnyView(view); return r }
  public func content<V: View>(@ViewBuilder _ view: () -> V) -> Self { content(view()) }
  public func density(_ value: ListItemDensity) -> Self { var r = self; r.rowDensity = value; return r }
  public func compactPadding(_ points: Double) -> Self { var r = self; r.compactPaddingPoints = points; return r }
  public func compactPadding(_ token: Tokens.Space) -> Self { compactPadding(Double(token.value)) }
  public func active(_ value: Bool = true) -> Self { var r = self; r.isActive = value; return r }
  public func bloomDisabled(_ value: Bool = true) -> Self { var r = self; r.isDisabled = value; return r }
  /// `.label(…)`: its name for VoiceOver (the title otherwise).
  public func bloomLabel(_ text: String) -> Self { var r = self; r.accessibilityName = text; return r }
  /// `.onPress { … }`: the row's own press (its selected fill while held).
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> Self { var r = self; r.press = action; return r }
  /// `.onLongPress { … }`: a hold on the row, one gesture with its press.
  public func bloomOnLongPress(_ action: (@MainActor () -> Void)?) -> Self { var r = self; r.hold = action; return r }
}

private struct BloomListItemName: ViewModifier {
  let name: String?
  func body(content: Content) -> some View {
    if let name, !name.isEmpty { content.accessibilityLabel(name) } else { content }
  }
}

/// The row's press: the selected fill while held, at once.
private struct BloomListItemPress<S: Shape>: ButtonStyle {
  let shape: S
  let fill: SwiftUI.Color
  /// A control in the row is held: the press is the control's, and the row is not filled.
  var innerHeld = false

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .background { if configuration.isPressed && !innerHeld { shape.fill(fill) } }
      .contentShape(shape)
      .modifier(BloomReportPress(pressed: configuration.isPressed))
  }
}
#endif
