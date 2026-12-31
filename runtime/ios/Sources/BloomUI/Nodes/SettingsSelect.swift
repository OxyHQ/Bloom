#if canImport(SwiftUI)
import SwiftUI

/// One of a `SettingsSelect`'s choices written as a record (`{ value: "wifi", label: "Wi-Fi" }`): the value the binding
/// holds and the words the field shows (the compiler passes `value: \.value, label: \.label`).
public struct SettingsChoice<Value: Hashable>: Hashable {
  public let value: Value
  public let label: String

  public init(value: Value, label: String) {
    self.value = value
    self.label = label
  }
}

/// A compact single-choice field in a settings row. The binding remains owned by its caller.
public struct SettingsSelect<Item, Value: Hashable>: View {
  let title: String
  @Binding var selection: Value
  let items: [Item]
  let value: KeyPath<Item, Value>
  let label: KeyPath<Item, String>
  var compactField = true
  var disabledField = false
  var overrideSize: Tokens.ControlSize?
  @Environment(\.bloomControlSize) private var inheritedSize
  @Environment(\.bloomPalette) private var palette
  @Environment(\.isEnabled) private var enabled
  #if os(iOS)
  @State private var showingChoices = false
  #endif

  public init(_ title: String, _ selection: Binding<Value>, _ items: [Item], value: KeyPath<Item, Value>, label: KeyPath<Item, String>) {
    self.title = title
    _selection = selection
    self.items = items
    self.value = value
    self.label = label
  }

  var display: String {
    items.first { $0[keyPath: value] == selection }?[keyPath: label] ?? "\(selection)"
  }

  public var body: some View {
    #if os(iOS)
    SwiftUI.Button { present(true) } label: { field }
      .buttonStyle(.plain)
      .accessibilityLabel(title)
      .accessibilityValue(display)
      .disabled(disabledField)
      .fullScreenCover(isPresented: $showingChoices) {
        // A settings row may live inside a 52-point Fabric host. Present the
        // detached Bloom sheet in its own full-size coordinate space.
        SettingsChoicesSheet(title: title, close: { present(false) }) { dismiss in
          choices(dismiss)
        }.environment(\.bloomPalette, palette)
        .presentationBackground(.clear)
      }
    #else
    SwiftUI.Menu { choices({}) } label: { field }
      .menuStyle(.borderlessButton).menuIndicator(.hidden)
      .accessibilityLabel(title).accessibilityValue(display).disabled(disabledField)
    #endif
  }

  #if os(iOS)
  private func present(_ open: Bool) {
    var transaction = Transaction()
    transaction.disablesAnimations = true
    withTransaction(transaction) { showingChoices = open }
  }
  #endif

  @ViewBuilder private func choices(_ dismiss: @escaping () -> Void) -> some View {
    ForEach(items, id: value) { item in
      let key = item[keyPath: value]
      BloomSelectChoice(label: item[keyPath: label], chosen: key == selection, disabled: false) {
        if enabled && !disabledField { selection = key }
        dismiss()
      }
    }
  }

  var field: some View {
    BloomSelectField(size: overrideSize ?? inheritedSize, compact: compactField, active: enabled && !disabledField) {
      SwiftUI.Text(verbatim: display)
    }
  }

  public func compact(_ on: Bool = true) -> Self { var result = self; result.compactField = on; return result }
  public func size(_ size: Tokens.ControlSize) -> Self { var result = self; result.overrideSize = size; return result }
  public func bloomDisabled(_ on: Bool = true) -> Self { var result = self; result.disabledField = on; return result }
  /// Width controls the anchored web list. Apple's sheet sizes itself to the viewport.
  public func width(_ width: Tokens.Space) -> Self { self }
  public func width(_ width: Double) -> Self { self }
}

/// The select family's pill (`SettingsSelect`, `Picker`): the chosen words and a chevron on the secondary fill with a hairline, at the
/// control's four heights (`xs` 28, `sm` 32, `md` 36, `lg` 44; 44 under a finger), `compact` (a settings row's) tighter.
struct BloomSelectField<Label: View>: View {
  let size: Tokens.ControlSize
  let compact: Bool
  let active: Bool
  @ViewBuilder let label: Label
  @Environment(\.bloomFieldError) private var fieldError
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let metrics: (font: Tokens.Font, side: CGFloat, top: CGFloat, gap: CGFloat, icon: Double, height: CGFloat) = switch size {
    case .xs: (.caption1, 8, 5, 4, 14, 28)
    case .sm: (.body2, 10, 6, 6, 16, 32)
    case .md: (.body, 12, 7, 8, 18, 36)
    case .lg, .xl: (.headline, 16, 10, 8, 20, 44)
    }
    #if os(iOS)
    let height: CGFloat = max(44, metrics.height)
    #else
    let height = metrics.height
    #endif
    return SwiftUI.HStack(spacing: compact ? 4 : metrics.gap) {
      label.font(BloomTextStyle.step(metrics.font, weight: 500).font)
        .lineLimit(1).foregroundStyle(palette.color(active ? "text" : "textTertiary"))
      Icon(.arrowDownS).size(metrics.icon).bloomForeground(.muted).accessibilityHidden(true)
    }
    .padding(.horizontal, metrics.side + 1).padding(.vertical, (compact ? 5 : metrics.top) + 1)
    .frame(minHeight: height)
    .background(Capsule().fill(palette.color(fieldError == nil ? "backgroundSecondary" : "errorSubtle")))
    .overlay(Capsule().inset(by: 0.5).stroke(palette.color("borderLight"), lineWidth: 1))
    .contentShape(Capsule())
  }
}

/// One choice of the select family's list: its words, a check when it is the chosen one, faded and pressing nothing when off.
struct BloomSelectChoice: View {
  let label: String
  let chosen: Bool
  let disabled: Bool
  let action: () -> Void

  var body: some View {
    SwiftUI.Button(action: action) {
      SwiftUI.HStack(spacing: 8) {
        SwiftUI.Text(verbatim: label)
        SwiftUI.Spacer(minLength: 8)
        if chosen { Icon(.check).size(16).accessibilityHidden(true) }
      }
      .font(BloomTextStyle.step(.body, weight: 500).font)
      .padding(.horizontal, 12).padding(.vertical, 6)
      .frame(minHeight: 44).contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .disabled(disabled)
    .opacity(disabled ? 0.4 : 1)
    .accessibilityLabel(label)
    .accessibilityAddTraits(chosen ? .isSelected : [])
  }
}

#if os(iOS)
/// The select family's list on a phone: the detached Bloom sheet, its title (when there is one) over the choices.
struct SettingsChoicesSheet<Choices: View>: View {
  let title: String
  let close: () -> Void
  @ViewBuilder let choices: (@escaping () -> Void) -> Choices
  @State private var visible = false
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    SwiftUI.Color.clear
      .bloomDetachedSheet(isPresented: $visible) {
        ViewThatFits(in: .vertical) {
          content.fixedSize(horizontal: false, vertical: true)
          SwiftUI.ScrollView { content }
        }
        .foregroundStyle(palette.color(.foreground))
        .accessibilityAction(.escape) { visible = false }
        .onDisappear { if !visible { close() } }
      }
      .onAppear { visible = true }
  }

  private var content: some View {
    SwiftUI.VStack(alignment: .leading, spacing: 2) {
      if !title.isEmpty {
        SwiftUI.Text(verbatim: title).font(BloomTextStyle.step(.headline, weight: 600).font)
          .padding(.horizontal, 12).padding(.bottom, 8).accessibilityAddTraits(.isHeader)
      }
      choices { visible = false }
    }
  }
}
#endif
#endif
