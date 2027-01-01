#if canImport(SwiftUI)
import SwiftUI
import Observation

// One local selection per presentation. A finger must have actually
// passed over the option it lifts on, including after an async load.
@MainActor @Observable private final class HoldSelection {
  var presented = false
  var aimed: UUID?
  @ObservationIgnored var anchor = CGRect.zero
  @ObservationIgnored var options: [UUID: (CGRect, () -> Void)] = [:]

  func hit(_ point: CGPoint) -> UUID? {
    options.first { $0.value.0.contains(point) }?.key
  }

  func choose(_ id: UUID) {
    guard presented, let option = options[id] else { return }
    dismiss()
    option.1()
  }

  func dismiss() {
    presented = false
    aimed = nil
    options.removeAll()
  }
}

@MainActor public struct HoldOption<Content: View>: View {
  private let content: Content
  private let label: String
  private let action: () -> Void
  @State private var key = UUID()
  @Environment(HoldSelection.self) private var selection: HoldSelection?

  public init(_ content: Content, _ label: String, _ action: @escaping () -> Void) {
    self.content = content
    self.label = label
    self.action = action
  }

  public var body: some View {
    SwiftUI.Button {
      if let selection { selection.choose(key) } else { action() }
    } label: {
      content
        .contentShape(SwiftUI.Circle())
        .overlay {
          if selection?.aimed == key { SwiftUI.Circle().strokeBorder(.tint, lineWidth: 3) }
        }
    }
    .buttonStyle(.plain)
    .accessibilityLabel(SwiftUI.Text(verbatim: label))
    .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { rect in
      selection?.options[key] = (rect, action)
    }
    .onDisappear { selection?.options.removeValue(forKey: key) }
  }
}

/// Use the same anchored system presentation as a Bloom menu, even at
/// phone width. Let the scroll view win until the press is recognized.
@MainActor public struct HoldPicker<Trigger: View, Tray: View>: View {
  private let trigger: Trigger
  private let label: String
  private let onPress: () -> Void
  private let tray: () -> Tray
  @State private var selection = HoldSelection()

  public init(_ trigger: Trigger, _ label: String, _ onPress: @escaping () -> Void,
              @ViewBuilder _ tray: @escaping () -> Tray) {
    self.trigger = trigger
    self.label = label
    self.onPress = onPress
    self.tray = tray
  }

  public var body: some View {
    @Bindable var state = selection
    let hold = LongPressGesture()
      .sequenced(before: DragGesture(minimumDistance: 0, coordinateSpace: .global))
      .onChanged { phase in
        if case .second(true, let drag) = phase {
          selection.presented = true
          if let drag { selection.aimed = selection.hit(drag.location) }
        }
      }
      .onEnded { phase in
        guard case .second(true, let drag) = phase, let drag else { return }
        if let aimed = selection.aimed, selection.hit(drag.location) == aimed {
          selection.choose(aimed)
        } else if !selection.anchor.contains(drag.location) {
          selection.dismiss()
        }
        selection.aimed = nil
      }
    trigger.environment(\.bloomMenuLabel, true)
      .contentShape(SwiftUI.Rectangle())
      .gesture(hold.exclusively(before: TapGesture().onEnded { onPress() }))
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(SwiftUI.Text(verbatim: label))
      .accessibilityAddTraits(.isButton)
      .accessibilityAction { onPress() }
      .accessibilityAction(named: SwiftUI.Text(verbatim: label)) { selection.presented = true }
      .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { selection.anchor = $0 }
      .popover(isPresented: $state.presented, attachmentAnchor: .rect(.bounds)) {
        tray()
          .padding(8)
          .fixedSize()
          .environment(selection)
          .presentationCompactAdaptation(.popover)
          .onDisappear { selection.dismiss() }
      }
  }
}
#endif
