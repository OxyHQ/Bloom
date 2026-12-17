// `Segmented` and `Option`, `Tabs` and `TabItem`, `Checkbox`: Bloom's choosing controls, ported from the Kotlin runtime
// (Segmented.kt, Tabs.kt, Checkbox.kt). The segmented control is a ButtonGroup of Bloom Buttons (ADR 0015): one Button an option,
// the chosen one `.selected` (the wash under the group's glass island).
#if canImport(SwiftUI)
import SwiftUI
import Bloom

// ---- Segmented / Option ------------------------------------------------------------------

/// What a `Segmented` hands its options: which value is chosen, how to choose one, and whether the whole control is off.
struct BloomSegmentedScope {
  let isChosen: (Any) -> Bool
  let choose: (Any) -> Void
  let disabled: Bool
}

private struct BloomSegmentedScopeKey: EnvironmentKey {
  static var defaultValue: BloomSegmentedScope? { nil }
}

extension EnvironmentValues {
  var bloomSegmentedScope: BloomSegmentedScope? {
    get { self[BloomSegmentedScopeKey.self] }
    set { self[BloomSegmentedScopeKey.self] = newValue }
  }
}

/// The segmented control's numbers (Chrome.kt's `ButtonGroup`, outside a top toolbar).
public enum BloomSegmentedMetrics {
  /// The island's height: `chromeControl`, 36 outside a top toolbar.
  public static let height = 36.0
  /// The hairline between two segments: 1 wide, 60% of the island's height.
  public static let dividerWidth = 1.0
  public static let dividerRatio = 0.6
  /// Its ink: the text colour at 14% (20% in the dark).
  public static func dividerOpacity(dark: Bool) -> Double { dark ? 0.2 : 0.14 }
  /// `plain`: no island, the segments 2 apart.
  public static let plainGap = 2.0
}

/// `Segmented($value, Option(a, "A"), Option(b, "B"))` or `Segmented($value) { Option(…) … }`: the options as Bloom Buttons side by
/// side on one island of glass, a hairline between each two, the one whose value `selection` holds chosen (`.selected`, the wash).
/// `.style(.plain)` draws no island and no hairlines (the segments 2 apart). `.size` is the group's control size, which the
/// island keeps at 36 as Android's does.
public struct Segmented<Value: Equatable>: View {
  @Binding var selection: Value
  private let segments: [AnyView]
  private let builder: AnyView?
  private var appearance: Tokens.SegmentedStyle = .solid
  private var controlSize: Tokens.ControlSize = .md
  private var isDisabled = false
  @Environment(\.bloomPalette) private var palette

  public init<each Segment: View>(_ selection: Binding<Value>, _ options: repeat each Segment) {
    self._selection = selection
    var list: [AnyView] = []
    repeat list.append(AnyView(each options))
    self.segments = list
    self.builder = nil
  }

  public init<Content: View>(_ selection: Binding<Value>, @ViewBuilder content: () -> Content) {
    self._selection = selection
    self.segments = []
    self.builder = AnyView(content())
  }

  public var body: some View {
    let binding = $selection
    let scope = BloomSegmentedScope(
      isChosen: { ($0 as? Value) == binding.wrappedValue },
      choose: { if let next = $0 as? Value { binding.wrappedValue = next } },
      disabled: isDisabled
    )
    Group {
      if appearance == .plain {
        SwiftUI.HStack(spacing: CGFloat(BloomSegmentedMetrics.plainGap)) { rows(dividers: false) }
      } else {
        SwiftUI.HStack(spacing: 0) { rows(dividers: true) }
          .frame(height: CGFloat(BloomSegmentedMetrics.height))
          .bloomMaterial(.glass(.regular), in: Capsule())
      }
    }
    .environment(\.bloomSegmentedScope, scope)
    .accessibilityElement(children: .contain)
  }

  @ViewBuilder private func rows(dividers: Bool) -> some View {
    ForEach(segments.indices, id: \.self) { index in
      if dividers && index > 0 { hairline }
      segments[index]
    }
    if let builder { builder }
  }

  private var hairline: some View {
    Rectangle()
      .fill(palette.color(BloomColor(.foreground, opacity: BloomSegmentedMetrics.dividerOpacity(dark: palette.scheme == .dark))))
      .frame(
        width: CGFloat(BloomSegmentedMetrics.dividerWidth),
        height: CGFloat(BloomSegmentedMetrics.height * BloomSegmentedMetrics.dividerRatio)
      )
      .accessibilityHidden(true)
  }

  public func style(_ value: Tokens.SegmentedStyle) -> Self { var s = self; s.appearance = value; return s }
  public func size(_ value: Tokens.ControlSize) -> Self { var s = self; s.controlSize = value; return s }
  public func bloomDisabled(_ value: Bool = true) -> Self { var s = self; s.isDisabled = value; return s }
  /// `.tabs()`: the control read as a tab list; the segments are already announced as chosen or not.
  public func tabs(_ value: Bool = true) -> Self { self }
}

/// `Option(value, "Label")`: one choice of the `Segmented` it is in, a plain neutral Bloom Button (the label in `lg` medium, 12 in
/// from each side), `.selected` while the selection holds `value`. `.leadingView(…)` is drawn before the label; `.iconOnly()` draws
/// it alone (a circle of the island's height), the label then its name for VoiceOver. A disabled one is faded and chooses nothing.
public struct Option<Value: Equatable>: View {
  let value: Value
  let label: String
  private var detail: String?
  private var isDisabled = false
  private var leading: AnyView?
  private var alone = false
  private var role: Tokens.ColorRole?
  private var ink: BloomColor?
  private var identifier: String?
  @Environment(\.bloomSegmentedScope) private var scope
  @Environment(\.bloomRadioScope) private var radio
  @Environment(\.bloomPickerScope) private var picker

  public init(_ value: Value, _ label: String) {
    self.value = value
    self.label = label
  }

  public var body: some View {
    if let picker {
      inPicker(picker)
    } else if let radio {
      BloomRadioRow(
        scope: radio,
        chosen: radio.isChosen(value),
        label: label,
        detail: detail,
        swatch: ink ?? role.flatMap { Tokens.Color(rawValue: $0.rawValue) }.map { BloomColor($0) },
        disabled: isDisabled,
        choose: { [value] in radio.choose(value) }
      )
    } else {
      segment
    }
  }

  /// Inside a `Picker`: its label in the pill while it is the chosen one (nothing otherwise), its row in the list.
  @ViewBuilder private func inPicker(_ picker: BloomPickerScope) -> some View {
    let chosen = picker.isChosen(value)
    switch picker.place {
    case .pill:
      if chosen { SwiftUI.Text(verbatim: label).preference(key: BloomPickerChosenKey.self, value: true) }
    case .list:
      BloomSelectChoice(label: label, chosen: chosen, disabled: isDisabled || picker.disabled) { [value] in picker.choose(value) }
        .accessibilityHint(detail ?? "")
        .accessibilityIdentifier(identifier ?? "")
    }
  }

  @ViewBuilder private var segment: some View {
    let chosen = scope?.isChosen(value) ?? false
    let solo = alone && leading != nil
    let button = Button(SwiftUI.HStack(spacing: 2) {
      if let leading { leading }
      if !solo { Text(label).lines(1).bloomFont(.lg) }
    })
    .style(.plain)
    .tint(.neutral)
    .size(.md)
    .selected(chosen)
    .iconOnly(solo)
    .bloomDisabled(isDisabled || scope?.disabled == true)
    .bloomOnPress { [value, scope] in scope?.choose(value) }
    let inked = (ink ?? role.flatMap { Tokens.Color(rawValue: $0.rawValue) }.map { BloomColor($0) }).map { button.bloomForeground($0) } ?? button
    Group {
      if solo { inked.bloomLabel(label) } else { inked }
    }
    .accessibilityHint(detail ?? "")
    .accessibilityIdentifier(identifier ?? "")
  }

  public func description(_ text: String) -> Self { var o = self; o.detail = text; return o }
  public func bloomDisabled(_ value: Bool = true) -> Self { var o = self; o.isDisabled = value; return o }
  public func leadingView<V: View>(_ view: V) -> Self { var o = self; o.leading = AnyView(view); return o }
  public func leadingView<V: View>(@ViewBuilder _ view: () -> V) -> Self { leadingView(view()) }
  public func iconOnly(_ value: Bool = true) -> Self { var o = self; o.alone = value; return o }
  public func tint(_ value: Tokens.ColorRole) -> Self { var o = self; o.role = value; return o }
  public func bloomForeground(_ color: BloomColor) -> Self { var o = self; o.ink = color; return o }
  public func bloomTestID(_ id: String) -> Self { var o = self; o.identifier = id; return o }
  public func id(_ id: String) -> Self { var o = self; o.identifier = id; return o }
}

// ---- Tabs / TabItem ----------------------------------------------------------------------

/// What a `Tabs` strip hands its tabs.
struct BloomTabsScope {
  let isChosen: (AnyHashable) -> Bool
  let choose: (AnyHashable) -> Void
  let style: Tokens.TabsStyle
  let fullWidth: Bool
  let indicator: Namespace.ID
}

private struct BloomTabsScopeKey: EnvironmentKey {
  static var defaultValue: BloomTabsScope? { nil }
}

extension EnvironmentValues {
  var bloomTabsScope: BloomTabsScope? {
    get { self[BloomTabsScopeKey.self] }
    set { self[BloomTabsScopeKey.self] = newValue }
  }
}

/// The tab strip's numbers (Tabs.kt, Bloom's `Tabs.tsx` `GEOMETRY`).
public enum BloomTabsMetrics {
  /// The tabs' gap.
  public static let gap = 4.0
  /// The baseline under an underline strip.
  public static let baseline = 1.0
  /// The chosen tab's indicator: 3 high, its top corners rounded, its foot flat.
  public static let indicatorHeight = 3.0
  /// A trigger's padding and its label-to-count gap: `underline` 10 × 8 and 10, `pill` and `filled` 8 × 5 and 4.
  public static func trigger(_ style: Tokens.TabsStyle) -> (x: Double, y: Double, countGap: Double) {
    style == .underline ? (10, 8, 10) : (8, 5, 4)
  }
  /// Above this a count reads `99+`.
  public static let maxCount = 99
  /// A count's text.
  public static func countText(_ count: Int) -> String { count > maxCount ? "\(maxCount)+" : "\(count)" }
  /// The indicator's glide: the emphasised curve, 250 ms.
  public static let glide = Animation.timingCurve(0.2, 0, 0, 1, duration: 0.25)
}

/// `Tabs($selection) { TabItem(value, "Label") … }.style(.underline)`: Bloom's tab strip, the tabs in a row 4 apart. Underlined, a
/// 1 pt baseline runs the strip in the hairline of the page (the text mixed over it at 14%, 20% dark) and the chosen tab's indicator
/// (the primary, 3 high, top corners rounded) sits on it under the tab's label and its padding, gliding to the next tab chosen
/// (at once with Reduce Motion). `.fullWidth()` shares the width among the tabs; otherwise a strip wider than its room scrolls sideways.
/// `.separator(.none)` draws no baseline.
public struct Tabs<Value: Hashable, Content: View>: View {
  @Binding var selection: Value
  let content: Content
  private var appearance: Tokens.TabsStyle = .underline
  private var spans = false
  private var openTab: Tokens.PressOpenTab = .report
  private var rule: Tokens.GroupedSeparator = .line
  @Namespace private var indicator
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ selection: Binding<Value>, @ViewBuilder content: () -> Content) {
    self._selection = selection
    self.content = content()
  }

  public var body: some View {
    let binding = $selection
    let scope = BloomTabsScope(
      isChosen: { $0 == AnyHashable(binding.wrappedValue) },
      choose: { if let next = $0.base as? Value { binding.wrappedValue = next } },
      style: appearance,
      fullWidth: spans,
      indicator: indicator
    )
    Group {
      if spans {
        strip
      } else {
        ViewThatFits(in: .horizontal) {
          strip
          SwiftUI.ScrollView(.horizontal, showsIndicators: false) { strip }
        }
      }
    }
    .environment(\.bloomTabsScope, scope)
    .animation(reduceMotion ? nil : BloomTabsMetrics.glide, value: AnyHashable(selection))
  }

  private var strip: some View {
    SwiftUI.HStack(alignment: .center, spacing: CGFloat(BloomTabsMetrics.gap)) { content }
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(alignment: .bottom) {
        if appearance == .underline, rule != .none {
          Rectangle()
            .fill(Self.hairline(page: palette.rgba(.page), text: palette.rgba(.foreground), dark: palette.scheme == .dark).color)
            .frame(height: CGFloat(BloomTabsMetrics.baseline))
        }
      }
      .accessibilityElement(children: .contain)
      .accessibilityAddTraits(.isTabBar)
  }

  /// `hairlineOn`: the text mixed over the page, 14% light and 20% dark.
  static func hairline(page: BloomRGBA, text: BloomRGBA, dark: Bool) -> BloomRGBA {
    page.mixed(with: text, dark ? 0.2 : 0.14)
  }

  public func style(_ value: Tokens.TabsStyle) -> Self { var t = self; t.appearance = value; return t }
  public func fullWidth(_ value: Bool = true) -> Self { var t = self; t.spans = value; return t }
  public func pressOpenTab(_ value: Tokens.PressOpenTab) -> Self { var t = self; t.openTab = value; return t }
  /// `.separator(.none)`: no baseline, for a row that draws the rule itself (a card's header).
  public func separator(_ value: Tokens.GroupedSeparator) -> Self { var t = self; t.rule = value; return t }
}

/// `TabItem(value, "Label")` in a `Tabs`: its label centred in the trigger's padding, the chosen tab's in `primaryText` and medium,
/// the others' in the text colour and regular (`.bloomFont`, `.bloomWeight` and `.bloomLeading` over them), and a count after it
/// (`.count(n)`); a press chooses it.
public struct TabItem: View {
  let value: AnyHashable
  let label: String
  private var counted = 0
  private var glyph: Glyph?
  private var isDisabled = false
  private var font: Tokens.Font?
  private var points: Double?
  private var weight: Tokens.Weight?
  private var leadingPoints: Double?
  private var leadingToken: Tokens.Leading?
  private var outer = EdgeInsets()
  private var identifier: String?
  @Environment(\.bloomTabsScope) private var scope

  public init<V: Hashable>(_ value: V, _ label: String) {
    self.value = AnyHashable(value)
    self.label = label
  }

  public var body: some View {
    let chosen = scope?.isChosen(value) ?? false
    let style = scope?.style ?? .underline
    let geometry = BloomTabsMetrics.trigger(style)
    let ink = BloomColor(chosen ? .primaryText : .foreground)
    SwiftUI.HStack(spacing: CGFloat(geometry.countGap)) {
      if let glyph { Icon(glyph).size(.sm).bloomForeground(ink) }
      labelText(chosen: chosen, ink: ink)
      if counted > 0 { BloomTabCount(count: counted, chosen: chosen) }
    }
    .padding(.horizontal, CGFloat(geometry.x))
    .padding(.vertical, CGFloat(geometry.y))
    .padding(outer)
    .frame(maxWidth: scope?.fullWidth == true ? .infinity : nil)
    // An underlined tab keeps the baseline's room under it, so its indicator lands on the strip's baseline.
    .padding(.bottom, style == .underline ? CGFloat(BloomTabsMetrics.baseline) : 0)
    .overlay(alignment: .bottom) {
      if chosen, style == .underline, let scope {
        UnevenRoundedRectangle(
          topLeadingRadius: CGFloat(BloomTabsMetrics.indicatorHeight),
          topTrailingRadius: CGFloat(BloomTabsMetrics.indicatorHeight),
          style: .circular
        )
        .fill(BloomTabIndicatorFill())
        .frame(height: CGFloat(BloomTabsMetrics.indicatorHeight))
        .padding(.horizontal, CGFloat(geometry.x))
        .matchedGeometryEffect(id: "bloom-tabs-indicator", in: scope.indicator)
        .accessibilityHidden(true)
      }
    }
    .opacity(isDisabled ? 0.5 : 1)
    .bloomOnPress { [value, scope] in if !isDisabled { scope?.choose(value) } }
    .accessibilityAddTraits(chosen ? [.isSelected] : [])
    .accessibilityIdentifier(identifier ?? "")
  }

  private func labelText(chosen: Bool, ink: BloomColor) -> Text {
    var text = Text(label).lines(1).bloomForeground(ink).bloomWeight(weight ?? (chosen ? .medium : .regular))
    if let points { text = text.bloomFont(points) } else { text = text.bloomFont(font ?? .body) }
    if let leadingPoints { text = text.bloomLeading(leadingPoints) } else if let leadingToken { text = text.bloomLeading(leadingToken) }
    return text
  }

  public func count(_ value: Int) -> Self { var t = self; t.counted = value; return t }
  public func count(_ value: Double) -> Self { count(Int(value)) }
  public func icon(_ value: Glyph) -> Self { var t = self; t.glyph = value; return t }
  public func bloomDisabled(_ value: Bool = true) -> Self { var t = self; t.isDisabled = value; return t }
  public func bloomFont(_ value: Tokens.Font) -> Self { var t = self; t.font = value; t.points = nil; return t }
  public func bloomFont(_ value: Double) -> Self { var t = self; t.points = value; return t }
  public func bloomWeight(_ value: Tokens.Weight) -> Self { var t = self; t.weight = value; return t }
  public func bloomLeading(_ value: Double) -> Self { var t = self; t.leadingPoints = value; return t }
  public func bloomLeading(_ value: Tokens.Leading) -> Self { var t = self; t.leadingToken = value; return t }
  public func bloomPadding(_ edge: Tokens.Edge = .all, _ points: Double) -> Self {
    var t = self
    let p = CGFloat(points)
    switch edge {
    case .all: t.outer = EdgeInsets(top: p, leading: p, bottom: p, trailing: p)
    case .horizontal: t.outer.leading = p; t.outer.trailing = p
    case .vertical: t.outer.top = p; t.outer.bottom = p
    case .top: t.outer.top = p
    case .bottom: t.outer.bottom = p
    case .leading, .left: t.outer.leading = p
    case .trailing, .right: t.outer.trailing = p
    }
    return t
  }
  public func bloomPadding(_ edge: Tokens.Edge = .all, _ space: Tokens.Padding) -> Self { bloomPadding(edge, Double(space.points)) }
  public func bloomPadding(_ points: Double) -> Self { bloomPadding(.all, points) }
  public func bloomPadding(_ space: Tokens.Padding) -> Self { bloomPadding(.all, Double(space.points)) }
  public func bloomTestID(_ id: String) -> Self { var t = self; t.identifier = id; return t }
  public func id(_ id: String) -> Self { var t = self; t.identifier = id; return t }
}

/// The indicator's paint: the theme's primary.
private struct BloomTabIndicatorFill: ShapeStyle {
  func resolve(in environment: EnvironmentValues) -> SwiftUI.Color {
    environment.bloomPalette.color(BloomColor(.primary))
  }
}

/// A tab's count: radius 4, 4 across and 1 down, `caption-1` medium; the chosen tab's on `primarySubtle` in its label's ink, the
/// others' on the popover fill in the text colour, the whole badge at 50%.
private struct BloomTabCount: View {
  let count: Int
  let chosen: Bool
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    Text(BloomTabsMetrics.countText(count))
      .lines(1)
      .bloomFont(.caption1)
      .bloomWeight(.medium)
      .bloomForeground(BloomColor(chosen ? .primaryText : .foreground))
      .padding(.horizontal, 4)
      .padding(.vertical, 1)
      .background(palette.color(BloomColor(chosen ? .primarySubtle : .popover)), in: RoundedRectangle(cornerRadius: 4))
      .opacity(chosen ? 1 : 0.5)
  }
}

// ---- Checkbox ----------------------------------------------------------------------------

/// The checkbox's numbers (Checkbox.kt, Bloom's src/checkbox).
public enum BloomCheckboxMetrics {
  /// The box: 12, 14, 16 or 20.
  public static func box(_ size: Tokens.ControlSize) -> Double {
    switch size {
    case .xs: 12
    case .sm: 14
    case .md: 16
    case .lg, .xl: 20
    }
  }
  /// The box to its text: 4, 6, then 8.
  public static func gap(_ size: Tokens.ControlSize) -> Double {
    switch size {
    case .xs: 4
    case .sm: 6
    default: 8
    }
  }
  /// The label's and the description's type.
  public static func type(_ size: Tokens.ControlSize) -> (label: Tokens.Font, description: Tokens.Font) {
    switch size {
    case .xs: (.caption1, .caption1)
    case .sm: (.body2, .body2)
    case .md: (.body, .body)
    case .lg, .xl: (.headline, .body)
    }
  }
  public static let radius = 4.0
  /// What VoiceOver says of a read-only box.
  public static func stateWord(on: Bool, indeterminate: Bool) -> String {
    indeterminate ? "mixed" : on ? "checked" : "unchecked"
  }
}

/// `Checkbox($agreed, "I agree")`: a box of 12, 14, 16 or 20 (4 round) and its label (and `.description`) beside it. Unmarked it is
/// the card with a 1 border; marked it is the tone's colour (to 12% darker at its foot) with its tick (the bar of
/// `.indeterminate()`), a white 25% line along its top and the colour again as its edge. A disabled box dims, not its label;
/// `.readOnly()` draws the state at full strength and takes no press.
public struct Checkbox: View {
  @Binding var isOn: Bool
  let label: String
  private var detail: String?
  private var side: Tokens.ControlSize = .md
  private var tone: Tokens.Tone = .accent
  private var isDisabled = false
  private var isReadOnly = false
  private var isIndeterminate = false
  @Environment(\.bloomPalette) private var palette

  public init(_ isOn: Binding<Bool>, _ label: String = "") {
    self._isOn = isOn
    self.label = label
  }

  static let tick = Glyph(
    name: "BloomCheckboxTick", paths: ["M4 7.7002L6.64645 10.3466C6.84171 10.5419 7.15829 10.5419 7.35355 10.3466L12 5.7002"],
    width: 16, height: 16, strokeWidth: 2, cap: .round, join: .round)
  static let bar = Glyph(name: "BloomCheckboxBar", paths: ["M4.5 8H8H11.5"], width: 16, height: 16, strokeWidth: 2, cap: .round, join: .round)

  public var body: some View {
    let on = isOn
    let marked = on || isIndeterminate
    let box = CGFloat(BloomCheckboxMetrics.box(side))
    let type = BloomCheckboxMetrics.type(side)
    let hasText = !label.isEmpty || detail != nil
    let accent = palette.resolved(Loading.role(tone))
    let shape = RoundedRectangle(cornerRadius: CGFloat(BloomCheckboxMetrics.radius))
    let mark = SwiftUI.ZStack {
      if marked {
        shape.fill(LinearGradient(colors: [accent.color, accent.mixed(with: BloomRGBA(red: 0, green: 0, blue: 0), 0.12).color], startPoint: .top, endPoint: .bottom))
        shape.strokeBorder(accent.color, lineWidth: 2)
        Rectangle().fill(SwiftUI.Color.white.opacity(0.25)).frame(height: 2).frame(maxHeight: .infinity, alignment: .top)
        Icon(isIndeterminate ? Self.bar : Self.tick).size(Double(box)).bloomForeground(BloomColor(.onPrimary))
      } else {
        if !isDisabled { shape.fill(palette.color(BloomColor(.card))) }
        shape.strokeBorder(palette.color(BloomColor(.border)), lineWidth: 1)
      }
    }
    .frame(width: box, height: box)
    .clipShape(shape)
    .opacity(isDisabled ? 0.5 : 1)

    let row = SwiftUI.HStack(alignment: .firstTextBaseline, spacing: CGFloat(BloomCheckboxMetrics.gap(side))) {
      if hasText {
        // Centred on the label's first line.
        SwiftUI.Text(verbatim: "\u{200B}").font(BloomTextStyle.step(type.label).font).hidden()
          .overlay { mark }
          .frame(width: box)
        SwiftUI.VStack(alignment: .leading, spacing: 2) {
          if !label.isEmpty { Text(label).bloomFont(type.label).bloomWeight(.medium).bloomForeground(BloomColor(.foreground)) }
          if let detail { Text(detail).bloomFont(type.description).bloomForeground(BloomColor(.muted)) }
        }
      } else {
        mark
      }
    }
    .contentShape(Rectangle())
    .onTapGesture { if !isDisabled && !isReadOnly { isOn.toggle() } }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
    .accessibilityValue(BloomCheckboxMetrics.stateWord(on: on, indeterminate: isIndeterminate))
    .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
    return Group {
      if isReadOnly || isDisabled { row } else { row.accessibilityAction { isOn.toggle() } }
    }
  }

  public func description(_ text: String) -> Self { var c = self; c.detail = text; return c }
  public func size(_ value: Tokens.ControlSize) -> Self { var c = self; c.side = value; return c }
  public func tint(_ value: Tokens.Tone) -> Self { var c = self; c.tone = value; return c }
  public func bloomDisabled(_ value: Bool = true) -> Self { var c = self; c.isDisabled = value; return c }
  public func readOnly(_ value: Bool = true) -> Self { var c = self; c.isReadOnly = value; return c }
  public func indeterminate(_ value: Bool = true) -> Self { var c = self; c.isIndeterminate = value; return c }
}
#endif
