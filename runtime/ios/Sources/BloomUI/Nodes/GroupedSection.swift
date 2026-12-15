// `GroupedSection` and `GroupedSectionItem`: a settings group, as src/grouped-section draws it
// today (comfortable density): an uppercase caption title (11 pt semibold, tracking 0.6,
// `textSecondary`, padding 20 × 4/6), a card of radius 28 (circular) whose rows are separated
// by 2 pt of the page; each row 52 pt tall at least, padding 16 × 12, gap 12; its title 15/20
// medium, its description 13/18 muted on two lines; 16 pt below the section.
#if canImport(SwiftUI)
import SwiftUI

public struct GroupedSection<Content: View>: View {
  let content: Content
  var heading: String? = nil
  var footnote: String? = nil
  var divider: Tokens.GroupedSeparator = .space
  var footerLabel: String? = nil
  var footerAction: (@MainActor () -> Void)? = nil
  @Environment(\.bloomPalette) private var palette

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    BloomFlexLayout(axis: .vertical) {
      if let heading {
        SwiftUI.Text(verbatim: heading.uppercased())
          .font(.custom(BloomTextStyle.interPostScriptName, size: 11).weight(.semibold))
          .tracking(0.6)
          .foregroundStyle(palette.color(.muted))
          .padding(.horizontal, 20)
          .padding(.top, 4)
          .padding(.bottom, 6)
      }
      rows.clipShape(RoundedRectangle(cornerRadius: 28, style: .circular))
      if let footnote {
        SwiftUI.Text(verbatim: footnote)
          .font(.custom(BloomTextStyle.interPostScriptName, size: 12))
          .foregroundStyle(palette.color(.textTertiary))
          .padding(.horizontal, 20)
          .padding(.top, 6)
      }
    }
    .padding(.bottom, 16)
  }

  @ViewBuilder private var rows: some View {
    sectionRows
      .environment(\.bloomPalette, palette.onSurface(palette.rgba(.raisedFill)))
      .environment(\.bloomGroupedSeparator, divider)
  }

  @ViewBuilder private var sectionRows: some View {
    switch divider {
    case .line:
      // The one-point strip is visible only between rows. Painting the backing also
      // covers the leading inset under hosted content, including transparent children.
      BloomFlexLayout(axis: .vertical, gap: 1) {
        Group { content; footerRow }.background(palette.color(.raisedFill))
      }
      .background(alignment: .leading) {
        Rectangle().fill(palette.color(.foreground).opacity(palette.scheme == .dark ? 0.2 : 0.14)).padding(.leading, 16)
      }.background(palette.color(.raisedFill))
    case .space, .none:
      BloomFlexLayout(axis: .vertical, gap: divider == .space ? 2 : 0) {
        Group { content; footerRow }.background(palette.color(.raisedFill))
      }
    }
  }

  /// `.footerAction("See all", open)`: the card's last row, the one Button, plain and neutral, centred across it at a row's height.
  @ViewBuilder private var footerRow: some View {
    if let footerLabel, let footerAction {
      Button(footerLabel)
        .style(.plain)
        .tint(.neutral)
        .fullWidth()
        .bloomOnPress(footerAction)
        .frame(minHeight: 52)
    }
  }

  public func footerAction(_ label: String, _ action: @escaping @MainActor () -> Void) -> Self {
    var section = self; section.footerLabel = label; section.footerAction = action; return section
  }

  public func separator(_ mode: Tokens.GroupedSeparator) -> Self {
    var section = self; section.divider = mode; return section
  }

  /// `.title("General")`: the section's heading (the universal `title` is the node's here).
  public func bloomTitle(_ text: String) -> Self { var s = self; s.heading = text; return s }
  public func footer(_ text: String) -> Self { var s = self; s.footnote = text; return s }
  /// `.caption(…)`: the line under the section (its footer).
  public func caption(_ text: String?) -> Self { var s = self; s.footnote = text; return s }
  public func bloomTitle(_ text: String?) -> Self { var s = self; s.heading = text; return s }
  /// What the iOS grouped list draws its own way (the inset card's radius, a row's density), kept so a chain compiles.
  public func style(_ value: Tokens.GroupedSectionStyle) -> Self { self }
  public func radius(_ value: Double) -> Self { self }
  public func density(_ value: ListItemDensity) -> Self { self }
}

private struct BloomGroupedSeparatorKey: EnvironmentKey { static let defaultValue: Tokens.GroupedSeparator = .space }

extension EnvironmentValues {
  /// The separator of the `GroupedSection` around: a `GroupedSectionCollapse` sets its rows apart with it.
  var bloomGroupedSeparator: Tokens.GroupedSeparator {
    get { self[BloomGroupedSeparatorKey.self] }
    set { self[BloomGroupedSeparatorKey.self] = newValue }
  }
}

/// `GroupedSectionCollapse(open) { rows }`: rows of the section around shown while `open`, revealed and hidden in place over the kit's row
/// reveal (320 ms on `cubic-bezier(0.22, 1, 0.36, 1)`), as the DOM's and Android's. Shut it is nothing (the section's layout sets no gap
/// for it); open, its rows are set apart from each other by the section's separator, and the section sets it apart from the row above.
public struct GroupedSectionCollapse<Content: View>: View {
  let open: Bool
  let content: Content
  @Environment(\.bloomGroupedSeparator) private var divider

  public init(_ open: Bool, @ViewBuilder content: () -> Content) {
    self.open = open
    self.content = content()
  }

  public var body: some View {
    Group {
      if open {
        BloomFlexLayout(axis: .vertical, gap: divider == .space ? 2 : divider == .line ? 1 : 0) { content }
          .transition(.opacity)
      }
    }
    .animation(.timingCurve(0.22, 1, 0.36, 1, duration: 0.32), value: open)
  }
}

public struct GroupedSectionItem: View {
  let title: String
  var detail: String? = nil
  var titleLines: Int? = 1
  var detailLines: Int? = 2
  var valueText: String? = nil
  var leadingIcon: AnyView? = nil
  var trailingView: AnyView? = nil
  var wraps = false
  var press: (@MainActor () -> Void)? = nil
  var showsChevron: Bool? = nil
  var isDestructive = false
  /// `.disabled(on)`: the row dimmed and taking no press.
  var isDisabled = false
  /// `.label(…)`: what VoiceOver reads for the row, over its title.
  var spoken: String?
  @Environment(\.bloomPalette) private var palette

  public init(_ title: String) { self.title = title }

  public var body: some View {
    let row = SwiftUI.HStack(spacing: 12) {
      if let leadingIcon {
        leadingIcon.frame(minWidth: 28, minHeight: 28)
      }
      content
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    .frame(minHeight: 52)
    .background(palette.color(.surfaceFill))
    .opacity(isDisabled ? 0.5 : 1)
    .disabled(isDisabled)
    if let press {
      row.bloomPress(.flat, in: Rectangle(), pressedOpacity: 0.6, action: press)
        .accessibilityLabel(spoken ?? title)
        .accessibilityValue(valueText ?? "")
    } else if trailingView == nil {
      row.accessibilityElement(children: .combine)
    } else {
      row
    }
  }

  private var content: some View {
    WrapControlLayout(wraps: wraps) {
      BloomFlexLayout(axis: .vertical, gap: 2) {
        SwiftUI.Text(verbatim: title)
          .font(.custom(BloomTextStyle.interPostScriptName, size: 15).weight(.medium))
          .lineSpacing(20 - 15 * BloomTextStyle.interLineRatio)
          .foregroundStyle(palette.color(isDestructive ? .error : .foreground))
          .lineLimit(titleLines)
        if let detail, !detail.isEmpty {
          SwiftUI.Text(verbatim: detail)
            .font(.custom(BloomTextStyle.interPostScriptName, size: 13))
            .lineSpacing(18 - 13 * BloomTextStyle.interLineRatio)
            .foregroundStyle(palette.color(.muted))
            .lineLimit(detailLines)
        }
      }
      if let valueText, !valueText.isEmpty {
        SwiftUI.Text(verbatim: valueText)
          .font(.custom(BloomTextStyle.interPostScriptName, size: 13))
          .foregroundStyle(palette.color(.muted))
          .lineLimit(1)
      }
      if let trailingView { trailingView }
      if showsChevron ?? (press != nil) {
        Icon(.arrowRightS).size(.sm).bloomForeground(.textTertiary)
      }
    }
  }

  public func lines(_ count: Int) -> Self { var s = self; s.titleLines = count > 0 ? count : nil; return s }
  public func descriptionLines(_ count: Int) -> Self { var s = self; s.detailLines = count > 0 ? count : nil; return s }
  public func value(_ text: String) -> Self { var s = self; s.valueText = text; return s }
  public func leadingView<V: View>(_ icon: V) -> Self { var s = self; s.leadingIcon = AnyView(icon); return s }
  public func leadingView<V: View>(@ViewBuilder _ content: () -> V) -> Self { leadingView(content()) }
  public func description(_ text: String) -> Self { var s = self; s.detail = text; return s }
  /// `.description(signedIn ? none : "…")`: no line under the title when there is none.
  @_disfavoredOverload public func description(_ text: String?) -> Self { var s = self; s.detail = text; return s }
  public func trailing<V: View>(_ view: V) -> Self { var s = self; s.trailingView = AnyView(view); return s }
  public func trailing<V: View>(@ViewBuilder _ content: () -> V) -> Self { trailing(content()) }
  public func wrapControl(_ on: Bool = true) -> Self { var s = self; s.wraps = on; return s }
  public func chevron(_ on: Bool = true) -> Self { var s = self; s.showsChevron = on; return s }
  public func destructive(_ on: Bool = true) -> Self { var s = self; s.isDestructive = on; return s }
  public func bloomDisabled(_ on: Bool = true) -> Self { var s = self; s.isDisabled = on; return s }
  public func bloomLabel(_ text: String?) -> Self { var s = self; s.spoken = text; return s }
  public func bloomHint(_ text: String) -> Self { self }
  public func bloomTestID(_ text: String) -> Self { self }
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> Self { var s = self; s.press = action; return s }
}

/// A row's text beside its controls, or above them when the two do not fit with the text at
/// least 140 pt wide (`wrapControl`: `flexWrap`, row gap 8). Without `wraps`, always beside.
struct WrapControlLayout: Layout {
  let wraps: Bool
  let gap: CGFloat = 12
  let rowGap: CGFloat = 8
  let minText: CGFloat = 140

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let frames = layout(proposal.width, subviews)
    let w = frames.map { $0.maxX }.max() ?? 0
    let h = frames.map { $0.maxY }.max() ?? 0
    return CGSize(width: proposal.width.flatMap { $0.isFinite ? $0 : nil } ?? w, height: h)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let frames = layout(bounds.width, subviews)
    let rowHeight = frames.map { $0.maxY }.max() ?? 0
    for (child, frame) in zip(subviews, frames) {
      // Beside: each centred in the row; below: from the top.
      let y = frame.minY == 0 && frames.allSatisfy({ $0.minY == 0 }) ? (rowHeight - frame.height) / 2 : frame.minY
      child.place(at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + y), anchor: .topLeading, proposal: ProposedViewSize(frame.size))
    }
  }

  private func layout(_ width: CGFloat?, _ subviews: Subviews) -> [CGRect] {
    guard let text = subviews.first else { return [] }
    let controls = Array(subviews.dropFirst())
    let sizes = controls.map { $0.sizeThatFits(.unspecified) }
    let controlsWidth = sizes.map(\.width).reduce(0, +) + gap * CGFloat(sizes.count)
    let room = width.flatMap { $0.isFinite ? $0 : nil }
    let beside = !wraps || room.map { $0 - controlsWidth >= minText } ?? true
    var frames: [CGRect] = []
    if beside {
      let textWidth = room.map { max(0, $0 - controlsWidth) }
      let t = text.sizeThatFits(ProposedViewSize(width: textWidth, height: nil))
      frames.append(CGRect(x: 0, y: 0, width: textWidth ?? t.width, height: t.height))
      var x = (textWidth ?? t.width) + gap
      for s in sizes {
        frames.append(CGRect(x: x, y: 0, width: s.width, height: s.height))
        x += s.width + gap
      }
    } else {
      let t = text.sizeThatFits(ProposedViewSize(width: room, height: nil))
      frames.append(CGRect(x: 0, y: 0, width: room ?? t.width, height: t.height))
      var x: CGFloat = 0
      let y = t.height + rowGap
      for s in sizes {
        frames.append(CGRect(x: x, y: y, width: s.width, height: s.height))
        x += s.width + gap
      }
    }
    return frames
  }
}
#endif
