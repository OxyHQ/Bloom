// `VStack`, `HStack`, `ZStack`: Bloom's stacks (React Native's flex column and row, gap 0 and
// children stretched by default), on BloomFlexLayout.
#if canImport(SwiftUI)
import SwiftUI

public struct VStack<Content: View>: View {
  var align: Tokens.Alignment
  var gap: Double
  var justification: Tokens.Justify = .start
  let content: Content

  public init(alignment: Tokens.Alignment = .stretch, spacing: Tokens.Space = .none, @ViewBuilder content: () -> Content) {
    self.align = alignment
    self.gap = spacing.value
    self.content = content()
  }

  /// `spacing: "3"`: points.
  public init(alignment: Tokens.Alignment = .stretch, spacing points: Double, @ViewBuilder content: () -> Content) {
    self.align = alignment
    self.gap = points
    self.content = content()
  }

  public var body: some View {
    BloomFlexLayout(axis: .vertical, gap: CGFloat(gap), align: BloomCrossAlign(align), justify: BloomJustify(justification)) {
      content
    }
  }

  public func spacing(_ space: Tokens.Space) -> Self { var c = self; c.gap = space.value; return c }
  public func spacing(_ points: Double) -> Self { var c = self; c.gap = points; return c }
  public func align(_ alignment: Tokens.Alignment) -> Self { var c = self; c.align = alignment; return c }
  public func justify(_ j: Tokens.Justify) -> Self { var c = self; c.justification = j; return c }
}

public struct HStack<Content: View>: View {
  var align: Tokens.Alignment
  var gap: Double
  var justification: Tokens.Justify = .start
  /// `.wrap()`: the row breaks into lines when its children do not fit (CSS's `flex-wrap: wrap`).
  var wraps = false
  var lineGap: Double?
  let content: Content

  public init(alignment: Tokens.Alignment = .stretch, spacing: Tokens.Space = .none, @ViewBuilder content: () -> Content) {
    self.align = alignment
    self.gap = spacing.value
    self.content = content()
  }

  /// `spacing: "3"`: points.
  public init(alignment: Tokens.Alignment = .stretch, spacing points: Double, @ViewBuilder content: () -> Content) {
    self.align = alignment
    self.gap = points
    self.content = content()
  }

  public var body: some View {
    if wraps {
      BloomWrapLayout(gap: CGFloat(gap), lineGap: CGFloat(lineGap ?? gap)) { content }
    } else {
      BloomFlexLayout(axis: .horizontal, gap: CGFloat(gap), align: BloomCrossAlign(align), justify: BloomJustify(justification)) {
        content
      }
    }
  }

  public func wrap(_ value: Bool = true) -> Self { var c = self; c.wraps = value; return c }
  public func verticalSpacing(_ space: Tokens.Space) -> Self { var c = self; c.lineGap = space.value; return c }
  public func verticalSpacing(_ points: Double) -> Self { var c = self; c.lineGap = points; return c }
  public func horizontalSpacing(_ space: Tokens.Space) -> Self { spacing(space) }
  public func horizontalSpacing(_ points: Double) -> Self { spacing(points) }

  public func spacing(_ space: Tokens.Space) -> Self { var c = self; c.gap = space.value; return c }
  public func spacing(_ points: Double) -> Self { var c = self; c.gap = points; return c }
  public func align(_ alignment: Tokens.Alignment) -> Self { var c = self; c.align = alignment; return c }
  public func justify(_ j: Tokens.Justify) -> Self { var c = self; c.justification = j; return c }
}

/// Children drawn over one another, aligned in the stack.
public struct ZStack<Content: View>: View {
  var layerAlignment: SwiftUI.Alignment
  let content: Content

  public init(alignment: Tokens.Anchor = .center, @ViewBuilder content: () -> Content) {
    self.layerAlignment = alignment.swift
    self.content = content()
  }

  public var body: some View {
    SwiftUI.ZStack(alignment: layerAlignment) { content }
  }

  /// `.alignment(.bottom)`: where the layers sit in the stack.
  public func alignment(_ anchor: Tokens.Anchor) -> Self { var z = self; z.layerAlignment = anchor.swift; return z }
}

extension BloomJustify {
  init(_ token: Tokens.Justify) {
    switch token {
    case .start: self = .start
    case .center: self = .center
    case .end: self = .end
    case .between: self = .spaceBetween
    case .around: self = .spaceAround
    case .evenly: self = .spaceEvenly
    }
  }
}

extension Tokens.Anchor {
  var swift: SwiftUI.Alignment {
    switch self {
    case .center: .center
    case .top: .top
    case .bottom: .bottom
    case .leading: .leading
    case .trailing: .trailing
    case .topLeading: .topLeading
    case .topTrailing: .topTrailing
    case .bottomLeading: .bottomLeading
    case .bottomTrailing: .bottomTrailing
    }
  }
}

/// A line between views: 1 pt of `input` (`borderLight`), full width; vertical in a row.
/// A line between things (Kotlin's `Divider`): the input colour, 1 high, the row's width; with a label, the label between two lines
/// (`align` puts it at the start or the end), its own words body-medium in the muted colour; `.lineStyle(.double)` a line above and
/// below, `.fill` a filled band; `.axis(.vertical)` a 1 wide line the stack's height.
public struct Divider: View {
  private var label: AnyView?
  private var style: Tokens.DividerStyle = .single
  private var placement: Tokens.DividerAlign = .center
  private var gap: Double = 0
  private var ink: BloomColor?
  private var direction: Tokens.Axis = .horizontal
  @Environment(\.bloomPalette) private var palette

  public init() {}

  public init(_ text: String) {
    label = AnyView(Text(text).bloomFont(.body).bloomWeight(.medium).bloomForeground(BloomColor(.muted)))
  }

  public init<Label: View>(_ view: Label) { label = AnyView(view) }

  public var body: some View {
    let line = palette.color(ink ?? BloomColor(.input))
    if direction == .vertical {
      Rectangle().fill(line).frame(width: 1).frame(maxHeight: .infinity).padding(.horizontal, CGFloat(gap))
    } else if let label {
      SwiftUI.HStack(spacing: 12) {
        if style == .single && placement != .start { Rectangle().fill(line).frame(height: 1).frame(maxWidth: .infinity) }
        label
        if style == .single && placement != .end { Rectangle().fill(line).frame(height: 1).frame(maxWidth: .infinity) }
      }
      .padding(.horizontal, style == .fill ? 16 : 0)
      .padding(.vertical, style == .single ? 0 : 10)
      .frame(maxWidth: .infinity, alignment: placement == .start ? .leading : placement == .end ? .trailing : .center)
      .background {
        if style == .fill { RoundedRectangle(cornerRadius: 10).fill(palette.color(.card)) }
        if style == .double { VStack(spacing: 0) { Rectangle().fill(line).frame(height: 1); Spacer(minLength: 0); Rectangle().fill(line).frame(height: 1) } }
      }
      .padding(.vertical, CGFloat(gap))
    } else {
      Group {
        switch style {
        case .double:
          SwiftUI.VStack(spacing: 6) { Rectangle().fill(line).frame(height: 1); Rectangle().fill(line).frame(height: 1) }
        case .fill:
          Capsule().fill(palette.color(.card)).frame(height: 8)
        case .single:
          Rectangle().fill(line).frame(height: 1)
        }
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, CGFloat(gap))
    }
  }

  public func lineStyle(_ value: Tokens.DividerStyle) -> Self { var d = self; d.style = value; return d }
  public func align(_ value: Tokens.DividerAlign) -> Self { var d = self; d.placement = value; return d }
  public func spacing(_ value: Tokens.Space) -> Self { var d = self; d.gap = value.value; return d }
  public func spacing(_ value: Double) -> Self { var d = self; d.gap = value; return d }
  public func tint(_ value: BloomColor) -> Self { var d = self; d.ink = value; return d }
  public func axis(_ value: Tokens.Axis) -> Self { var d = self; d.direction = value; return d }
}
#endif

#if canImport(SwiftUI)
/// `Label("12", icon: .like)`: the glyph and the text in a row, `xs` apart (the language lowers it so on the DOM and
/// Android: `HStack { Icon(icon); Text(text) }.spacing(.xs)`).
public struct Label: View {
  let text: String
  let icon: Glyph

  public init(_ text: String, icon: Glyph) {
    self.text = text
    self.icon = icon
  }

  public var body: some View {
    HStack(alignment: .center, spacing: .xs) {
      Icon(icon)
      Text(text)
    }
  }
}
/// A wrapping row (`HStack { … }.wrap()`): children left to right at their own size, a new line when the next does not fit, each line
/// `lineGap` under the one before.
public struct BloomWrapLayout: Layout {
  let gap: CGFloat
  let lineGap: CGFloat

  public func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let rows = lines(width: proposal.width ?? .infinity, subviews)
    let width = rows.map(\.width).max() ?? 0
    let height = rows.map(\.height).reduce(0, +) + lineGap * CGFloat(max(0, rows.count - 1))
    return CGSize(width: proposal.width.map { min($0, width) } ?? width, height: height)
  }

  public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    var y = bounds.minY
    for row in lines(width: bounds.width, subviews) {
      var x = bounds.minX
      for i in row.items {
        let size = subviews[i].sizeThatFits(.unspecified)
        subviews[i].place(at: CGPoint(x: x, y: y + (row.height - size.height) / 2), proposal: ProposedViewSize(size))
        x += size.width + gap
      }
      y += row.height + lineGap
    }
  }

  private struct Line { var items: [Int] = []; var width: CGFloat = 0; var height: CGFloat = 0 }

  private func lines(width: CGFloat, _ subviews: Subviews) -> [Line] {
    var out: [Line] = []
    var line = Line()
    for i in subviews.indices {
      let size = subviews[i].sizeThatFits(.unspecified)
      let next = line.items.isEmpty ? size.width : line.width + gap + size.width
      if !line.items.isEmpty && next > width {
        out.append(line)
        line = Line()
      }
      line.width = line.items.isEmpty ? size.width : line.width + gap + size.width
      line.height = max(line.height, size.height)
      line.items.append(i)
    }
    if !line.items.isEmpty { out.append(line) }
    return out
  }
}
#endif
