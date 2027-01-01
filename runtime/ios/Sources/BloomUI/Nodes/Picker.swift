// `Picker($selection, Option(value, label)…)` or `Picker($selection) { for … { Option(…) } }` on SwiftUI, as Android's `Picker.kt` and
// the DOM's `forms.ts` draw it (Bloom's `Select`): the select family's pill (`BloomSelectField`, SettingsSelect's) showing the chosen
// option's label, the placeholder in the quiet ink while none is, which opens the family's list (the detached sheet on a phone, a menu
// elsewhere). The options are the picker's own children: inside it an `Option` draws its label in the pill when it is the chosen one
// (and nothing otherwise) and its row in the list, so the pill is right from the first frame with no list of options read ahead. A
// disabled option is faded and chooses nothing; `.presented($open)` is whether the list is open, both ways; `.disabled()` takes the
// pill's press away.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// A selection can still be empty while a picker only ever sends concrete choices.
@MainActor
public func bloomPickerBinding<Value>(
  get: @escaping @MainActor () -> Value?,
  set: @escaping @MainActor (Value) -> Void
) -> Binding<Value?> {
  Binding(get: get, set: { if let value = $0 { set(value) } })
}

/// What a `Picker` hands its options: where they are drawn (the pill or the list), which value is chosen and how to choose one.
struct BloomPickerScope {
  enum Place { case pill, list }
  let place: Place
  let isChosen: (Any) -> Bool
  let choose: (Any) -> Void
  let disabled: Bool
}

private struct BloomPickerScopeKey: EnvironmentKey {
  static var defaultValue: BloomPickerScope? { nil }
}

extension EnvironmentValues {
  var bloomPickerScope: BloomPickerScope? {
    get { self[BloomPickerScopeKey.self] }
    set { self[BloomPickerScopeKey.self] = newValue }
  }
}

/// Whether an option of the pill is the chosen one: read in the same pass, so the placeholder shows only while none is.
struct BloomPickerChosenKey: PreferenceKey {
  static var defaultValue: Bool { false }
  static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

public struct Picker<Value: Equatable>: View {
  @Binding var selection: Value
  private let options: [AnyView]
  private let builder: AnyView?
  private var placeholderText: String?
  private var overrideSize: Tokens.ControlSize?
  private var isDisabled = false
  private var openBinding: Binding<Bool>?
  @State private var ownOpen = false
  @Environment(\.bloomControlSize) private var inheritedSize
  @Environment(\.bloomPalette) private var palette
  @Environment(\.isEnabled) private var enabled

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

  private var open: Binding<Bool> { openBinding ?? $ownOpen }

  private func scope(_ place: BloomPickerScope.Place, active: Bool, dismiss: @escaping () -> Void = {}) -> BloomPickerScope {
    let binding = $selection
    return BloomPickerScope(
      place: place,
      isChosen: { ($0 as? Value) == binding.wrappedValue },
      choose: { value in
        if active, let next = value as? Value { binding.wrappedValue = next }
        dismiss()
      },
      disabled: !active
    )
  }

  private func choices(_ scope: BloomPickerScope) -> some View {
    SwiftUI.Group {
      ForEach(options.indices, id: \.self) { options[$0] }
      if let builder { builder }
    }
    .environment(\.bloomPickerScope, scope)
  }

  public var body: some View {
    let active = enabled && !isDisabled
    let field = BloomSelectField(size: overrideSize ?? inheritedSize, compact: false, active: active) {
      SwiftUI.ZStack(alignment: .leading) {
        if let placeholderText { SwiftUI.Text(verbatim: placeholderText).hidden() }
        choices(scope(.pill, active: active))
      }
      .overlayPreferenceValue(BloomPickerChosenKey.self, alignment: .leading) { chosen in
        if !chosen, let placeholderText {
          SwiftUI.Text(verbatim: placeholderText).foregroundStyle(palette.color(.muted))
        }
      }
    }
    #if os(iOS)
    SwiftUI.Button { present(true) } label: { field }
      .buttonStyle(.plain)
      .disabled(!active)
      .fullScreenCover(isPresented: open) {
        SettingsChoicesSheet(title: placeholderText ?? "", close: { present(false) }) { dismiss in
          choices(scope(.list, active: active, dismiss: dismiss))
        }
        .environment(\.bloomPalette, palette)
        .presentationBackground(.clear)
      }
    #else
    SwiftUI.Menu { choices(scope(.list, active: active)) } label: { field }
      .menuStyle(.borderlessButton).menuIndicator(.hidden)
      .disabled(!active)
    #endif
  }

  #if os(iOS)
  private func present(_ shown: Bool) {
    var transaction = Transaction()
    transaction.disablesAnimations = true
    withTransaction(transaction) { open.wrappedValue = shown }
  }
  #endif

  public func placeholder(_ text: String) -> Self { var p = self; p.placeholderText = text; return p }
  public func size(_ value: Tokens.ControlSize) -> Self { var p = self; p.overrideSize = value; return p }
  public func bloomDisabled(_ value: Bool = true) -> Self { var p = self; p.isDisabled = value; return p }
  /// `.presented($open)`: whether the list is open, which the picker sets as it opens and closes it, and the app may set.
  public func presented(_ open: Binding<Bool>) -> Self { var p = self; p.openBinding = open; return p }
}
#endif
