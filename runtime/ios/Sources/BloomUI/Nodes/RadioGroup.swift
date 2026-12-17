// `RadioGroup($choice) { Option(a, "A") … }` on iOS, as the DOM's `forms.ts` and Compose's `RadioGroup.kt` draw it: one choice of its
// options, 8 apart. `default` a column of rows (the radio mark centred on the label's first line, 8 before the label, medium, over its
// description, muted); `card` each option a card (a 10 corner, a hairline, the card fill, 12 above and below, 16 before, 20 after), the
// label and description at the start and the mark at the end; `chip` a wrapping row of outlined pills (32, 36, 40, 44 tall), the chosen
// one outlined in the text's ink; `swatch` a wrapping row of discs in each option's tint (16, 18, 22, 26), the chosen one with a white
// centre dot. The size sets the type (xs 12/16, sm 13/18, md 14/20, lg 16/22). A disabled option (or group) is at half opacity.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// What a `RadioGroup` hands its options.
struct BloomRadioScope {
  let isChosen: (Any) -> Bool
  let choose: (Any) -> Void
  let style: Tokens.RadioStyle
  let size: Tokens.ControlSize
  let disabled: Bool
}

private struct BloomRadioScopeKey: EnvironmentKey {
  static var defaultValue: BloomRadioScope? { nil }
}

extension EnvironmentValues {
  var bloomRadioScope: BloomRadioScope? {
    get { self[BloomRadioScopeKey.self] }
    set { self[BloomRadioScopeKey.self] = newValue }
  }
}

/// The label's size and line for a group's size.
func radioType(_ size: Tokens.ControlSize) -> (size: Double, line: Double) {
  switch size {
  case .xs: (12, 16)
  case .sm: (13, 18)
  case .lg, .xl: (16, 22)
  case .md: (14, 20)
  }
}

public struct RadioGroup<Value: Equatable>: View {
  @Binding var selection: Value
  private let options: [AnyView]
  private let builder: AnyView?
  private var appearance: Tokens.RadioStyle = .default
  private var controlSize: Tokens.ControlSize = .md
  private var isDisabled = false

  public init<each Choice: View>(_ selection: Binding<Value>, _ options: repeat each Choice) {
    self._selection = selection
    var list: [AnyView] = []
    repeat list.append(AnyView(each options))
    self.options = list
    self.builder = nil
  }

  public init<Content: View>(_ selection: Binding<Value>, @ViewBuilder content: () -> Content) {
    self._selection = selection
    self.options = []
    self.builder = AnyView(content())
  }

  public var body: some View {
    let binding = $selection
    let scope = BloomRadioScope(
      isChosen: { ($0 as? Value) == binding.wrappedValue },
      choose: { if let next = $0 as? Value { binding.wrappedValue = next } },
      style: appearance,
      size: controlSize,
      disabled: isDisabled
    )
    Group {
      if appearance == .chip || appearance == .swatch {
        BloomSortableFlowLayout(gap: 8) { all }
      } else {
        SwiftUI.VStack(alignment: .leading, spacing: 8) { all }
      }
    }
    .environment(\.bloomRadioScope, scope)
    .accessibilityElement(children: .contain)
  }

  @ViewBuilder private var all: some View {
    ForEach(options.indices, id: \.self) { index in options[index] }
    if let builder { builder }
  }

  public func style(_ value: Tokens.RadioStyle) -> Self { var g = self; g.appearance = value; return g }
  public func size(_ value: Tokens.ControlSize) -> Self { var g = self; g.controlSize = value; return g }
  public func tint(_ value: Tokens.Tone) -> Self { self }
  public func bloomDisabled(_ value: Bool = true) -> Self { var g = self; g.isDisabled = value; return g }
}

/// One option drawn as its radio group's row (`Option` in a `RadioGroup`).
struct BloomRadioRow: View {
  let scope: BloomRadioScope
  let chosen: Bool
  let label: String
  let detail: String?
  let swatch: BloomColor?
  let disabled: Bool
  let choose: () -> Void
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let off = disabled || scope.disabled
    let type = radioType(scope.size)
    let row = Group {
      switch scope.style {
      case .card:
        SwiftUI.HStack(spacing: 12) {
          SwiftUI.VStack(alignment: .leading, spacing: 2) {
            Text(label).bloomFont(type.size).bloomLeading(type.line).bloomWeight(.medium).lines(1)
            if let detail, !detail.isEmpty {
              Text(detail).bloomFont(type.size).bloomLeading(type.line).lines(1).bloomForeground(BloomColor(.muted))
            }
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          RadioIndicator(chosen).size(scope.size)
        }
        .padding(.leading, 16).padding(.trailing, 20).padding(.vertical, 12)
        .background(RoundedRectangle(cornerRadius: 10).fill(palette.color(BloomColor(.card))))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(palette.color(BloomColor(.border)), lineWidth: 1))
      case .chip:
        let small = scope.size == .xs || scope.size == .sm
        let height: Double = switch scope.size { case .xs: 32; case .sm: 36; case .lg, .xl: 44; case .md: 40 }
        Text(label).bloomFont(small ? 13 : type.size).bloomLeading(small ? 18 : type.line).bloomWeight(.medium).lines(1)
          .padding(.horizontal, scope.size == .xs ? 10 : 14).padding(.vertical, 6)
          .frame(minWidth: CGFloat(height), minHeight: CGFloat(height))
          .overlay(Capsule().strokeBorder(palette.color(BloomColor(chosen ? .foreground : .border)), lineWidth: 1))
      case .swatch:
        let disc: Double = switch scope.size { case .xs: 16; case .sm: 18; case .lg, .xl: 26; case .md: 22 }
        let dot: Double = switch scope.size { case .xs, .sm: 6; case .lg, .xl: 10; case .md: 8 }
        Circle().fill(palette.color(swatch ?? BloomColor(.foreground)))
          .frame(width: CGFloat(disc), height: CGFloat(disc))
          .overlay { if chosen { Circle().fill(SwiftUI.Color.white).frame(width: CGFloat(dot), height: CGFloat(dot)) } }
      default:
        SwiftUI.HStack(alignment: .top, spacing: 8) {
          RadioIndicator(chosen).size(scope.size).frame(height: CGFloat(type.line))
          SwiftUI.VStack(alignment: .leading, spacing: 2) {
            Text(label).bloomFont(type.size).bloomLeading(type.line).bloomWeight(.medium)
            if let detail, !detail.isEmpty {
              Text(detail).bloomFont(type.size).bloomLeading(type.line).bloomForeground(BloomColor(.muted))
            }
          }
        }
      }
    }
    row
      .contentShape(Rectangle())
      .opacity(off ? 0.5 : 1)
      .onTapGesture { if !off { choose() } }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(label)
      .accessibilityHint(detail ?? "")
      .accessibilityAddTraits(chosen ? [.isButton, .isSelected] : .isButton)
  }
}
#endif
