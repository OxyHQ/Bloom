#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// The same data as a Conversation action, without making the runtime import
/// a product or the package that uses the runtime.
public struct BloomMessageAction {
  let label: String
  let icon: Glyph?
  let hidden: Bool
  let destructive: Bool
  let startsGroup: Bool
  let onPress: () -> Void

  public init(label: String, icon: Glyph? = nil, hidden: Bool = false, destructive: Bool = false,
              startsGroup: Bool = false, onPress: @escaping () -> Void) {
    self.label = label
    self.icon = icon
    self.hidden = hidden
    self.destructive = destructive
    self.startsGroup = startsGroup
    self.onPress = onPress
  }
}

public struct BloomMessagePicker {
  let label: String
  let icon: Glyph
  let content: () -> any View

  public init(label: String, icon: Glyph, content: @escaping () -> any View) {
    self.label = label
    self.icon = icon
    self.content = content
  }

  public static func from<T>(_ value: T?, _ make: (T) -> Self) -> Self? { value.map(make) }
}

public struct BloomMessageOptions {
  public var label = ""
  public var reactionLabel = ""
  public var reactions: [String] = []
  public var selected = ""
  public var selection: Bool?
  public var picker: BloomMessagePicker?
  public var speaker: (() -> any View)?
  public var reactionTint = BloomColor(.primary)
  public var mine = false
  public var onReact: ((String) -> Void)?
  public var onOpen: (() -> Void)?

  public init() {}
  public init(_ set: (inout Self) -> Void) { self.init(); set(&self) }
}

/// Use the system's anchored popover even on a phone. Its rows, type and
/// destructive colours come from the same menu as any other Bloom action.
@MainActor public struct MessageContextMenu<Content: View>: View {
  private let content: Content
  private let rows: [BloomMessageAction]
  private let options: BloomMessageOptions
  private var presentation: Binding<Bool>?
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomHasSelectionDrag) private var dragSelects
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var local = false
  @State private var expanded = false

  public init(_ content: Content, _ actions: [BloomMessageAction], _ options: BloomMessageOptions = .init()) {
    self.content = content
    self.rows = actions.filter { !$0.hidden }
    self.options = options
  }

  public func presented(_ value: Binding<Bool>) -> Self {
    var copy = self
    copy.presentation = value
    return copy
  }

  private var shown: Binding<Bool> { presentation ?? $local }

  private func open() {
    if let action = options.onOpen { action() }
    else if options.selection == nil { shown.wrappedValue = true }
  }

  @ViewBuilder private var trigger: some View {
    let bubble = content
      .contentShape(Rectangle())
      .onTapGesture { open() }
      .accessibilityAddTraits(options.selection == true ? [.isSelected, .isButton] : .isButton)
    if dragSelects || options.selection != nil {
      bubble
    } else {
      bubble.onLongPressGesture { shown.wrappedValue = true }
    }
  }

  public var body: some View {
    trigger
      .accessibilityAction(named: SwiftUI.Text(verbatim: options.label)) { shown.wrappedValue = true }
      .onChange(of: shown.wrappedValue) { _, open in if !open { expanded = false } }
      .popover(isPresented: shown, attachmentAnchor: .rect(.bounds)) {
        SwiftUI.VStack(alignment: options.mine ? .trailing : .leading, spacing: 6) {
          if let speaker = options.speaker { AnyView(speaker()) }
          if let react = options.onReact {
            reactions(react)
          }
          if expanded, let picker = options.picker {
            AnyView(picker.content())
          } else {
            ViewThatFits(in: .vertical) {
              actions
              SwiftUI.ScrollView { actions }
            }
          }
        }
        .padding(8)
        .frame(idealWidth: 352, maxWidth: 360)
        .presentationCompactAdaptation(.popover)
      }
  }

  private var actions: some View {
    SwiftUI.VStack(spacing: 0) {
      SwiftUI.ForEach(rows.indices, id: \.self) { index in
        let row = rows[index]
        if index > 0 && row.startsGroup { SwiftUI.Divider().padding(.vertical, 4) }
        BloomMenuRow(row.label, glyph: row.icon, destructive: row.destructive) {
          shown.wrappedValue = false
          row.onPress()
        }
      }
    }
    .fixedSize(horizontal: false, vertical: true)
  }

  private func reactions(_ react: @escaping (String) -> Void) -> some View {
    let tint = palette.color(options.reactionTint)
    return SwiftUI.ScrollView(.horizontal, showsIndicators: false) {
      SwiftUI.HStack(spacing: 0) {
        SwiftUI.ForEach(options.reactions, id: \.self) { emoji in
          let selected = options.selected == emoji
          SwiftUI.Button {
            shown.wrappedValue = false
            react(emoji)
          } label: {
            SwiftUI.Text(verbatim: emoji).font(.system(size: 23))
              .frame(width: 44, height: 44)
              .background(selected ? tint : .clear, in: Circle())
              .contentShape(Circle())
          }
          .accessibilityLabel(SwiftUI.Text(verbatim: options.reactionLabel + " " + emoji))
          .accessibilityAddTraits(selected ? .isSelected : [])
        }
        if let picker = options.picker {
          SwiftUI.Button {
            withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.18)) { expanded.toggle() }
          } label: {
            Icon(picker.icon).size(22).frame(width: 44, height: 44)
              .background(expanded ? tint.opacity(0.2) : .clear, in: Circle())
              .contentShape(Circle())
          }
          .accessibilityLabel(SwiftUI.Text(verbatim: picker.label))
          .accessibilityAddTraits(expanded ? .isSelected : [])
        }
      }
      .buttonStyle(.plain)
    }
    .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
    .frame(height: 44)
  }
}
#endif
