// The same bound search field can stand alone or occupy a destination's native toolbar.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

public struct Search: View {
  let query: Binding<String>
  private(set) var prompt = ""
  private(set) var canCollapse = false
  private(set) var clearAction: (() -> Void)?
  private(set) var submitAction: (() -> Void)?
  private(set) var focusBinding: Binding<Bool>?
  private(set) var returnKey: SwiftUI.SubmitLabel = .search
  private(set) var capitalization: Tokens.Autocapitalize?
  private(set) var correction: Bool?
  private(set) var isEditable = true
  @State private var expanded = false

  public init(_ query: Binding<String>) { self.query = query }

  public func placeholder(_ value: String) -> Self {
    var copy = self; copy.prompt = value; return copy
  }

  public func collapsible(_ enabled: Bool = true) -> Self {
    var copy = self; copy.canCollapse = enabled; return copy
  }

  public func onClearText(_ action: @escaping () -> Void) -> Self {
    var copy = self; copy.clearAction = action; return copy
  }

  public func onSubmit(_ action: @escaping () -> Void) -> Self {
    var copy = self; copy.submitAction = action; return copy
  }

  public func focused(_ binding: Binding<Bool>) -> Self {
    var copy = self; copy.focusBinding = binding; return copy
  }

  public func submitLabel(_ value: SwiftUI.SubmitLabel) -> Self {
    var copy = self; copy.returnKey = value; return copy
  }

  /// `.autocapitalize(.none)`: how the keyboard capitalises what is typed (a name, a handle: none).
  public func autocapitalize(_ value: Tokens.Autocapitalize) -> Self {
    var copy = self; copy.capitalization = value; return copy
  }

  /// `.editable(false)`: the query stays as it is (a full list takes no more).
  public func editable(_ value: Bool = true) -> Self {
    var copy = self; copy.isEditable = value; return copy
  }

  /// `.autocorrect(false)`: whether the keyboard corrects what is typed.
  public func autocorrect(_ enabled: Bool) -> Self {
    var copy = self; copy.correction = enabled; return copy
  }

  var accessiblePrompt: SwiftUI.Text {
    prompt.isEmpty ? SwiftUI.Text("Search") : SwiftUI.Text(verbatim: prompt)
  }

  public var body: some View {
    if canCollapse && !expanded {
      SearchTrigger(field: self) { expanded = true }
    } else {
      BoundSearchField(field: self, focusOnOpen: canCollapse, dismiss: canCollapse ? { expanded = false } : nil)
    }
  }
}

struct SearchTrigger: View {
  let field: Search
  let open: () -> Void

  var body: some View {
    SwiftUI.Button(action: open) {
      SwiftUI.Image(systemName: "magnifyingglass")
    }
    .accessibilityLabel(field.accessiblePrompt)
  }
}

struct BoundSearchField: View {
  let field: Search
  let focusOnOpen: Bool
  let dismiss: (() -> Void)?
  @Environment(\.bloomFloatingBottomToolbarInput) private var floatingBottomToolbar
  @FocusState private var focused: Bool

  @ViewBuilder var body: some View {
    let control = SwiftUI.HStack(spacing: 8) {
      SwiftUI.Image(systemName: "magnifyingglass").foregroundStyle(.secondary).accessibilityHidden(true)
      SwiftUI.TextField("", text: field.query, prompt: field.accessiblePrompt)
        .textFieldStyle(.plain)
        .modifier(BloomSecureTraits(capitalization: field.capitalization, correction: field.correction, content: nil))
        .disabled(!field.isEditable)
        .submitLabel(field.returnKey)
        .onSubmit { field.submitAction?() }
        .focused($focused)
        .accessibilityLabel(field.accessiblePrompt)
        .layoutPriority(1)
      if !floatingBottomToolbar && !field.query.wrappedValue.isEmpty {
        SwiftUI.Button {
          if let clearAction = field.clearAction { clearAction() }
          else { field.query.wrappedValue = "" }
          focused = true
        } label: { SwiftUI.Image(systemName: "xmark.circle.fill") }
          .accessibilityLabel(SwiftUI.Text(verbatim: String.common(.clearSearch)))
      }
      if let dismiss, !floatingBottomToolbar {
        SwiftUI.Button {
          focused = false
          dismiss()
        } label: { SwiftUI.Image(systemName: "xmark") }
          .accessibilityLabel(SwiftUI.Text(verbatim: String.common(.close)))
          .keyboardShortcut(.cancelAction)
      }
    }
    .onAppear { if focusOnOpen || field.focusBinding?.wrappedValue == true { focused = true } }
    .onChange(of: focused) { value in
      if field.focusBinding?.wrappedValue != value { field.focusBinding?.wrappedValue = value }
    }
    .onChange(of: field.focusBinding?.wrappedValue) { value in
      if let value, value != focused { focused = value }
    }
    let plate = Group {
      if floatingBottomToolbar {
        SwiftUI.HStack(spacing: Tokens.Space.sm.value) {
          control.padding(.horizontal, 14)
            .frame(maxWidth: .infinity, minHeight: Button<EmptyView>.metrics(for: .lg).height)
            .padding(.vertical, Tokens.Space.xs.value)
            .bloomGlass()
          if focused {
            Button { cancelEditing() } label: { SwiftUI.Image(systemName: "xmark") }
              .style(.glass).shape(.circle)
              .accessibilityLabel(SwiftUI.Text(verbatim: String.common(.cancel)))
              .keyboardShortcut(.cancelAction)
          }
        }
      } else { control }
    }
    if floatingBottomToolbar {
      plate.accessibilityAction(.escape) { if focused { cancelEditing() } }
    } else if let dismiss {
      plate.accessibilityAction(.escape) { focused = false; dismiss() }
    } else {
      plate
    }
  }

  private func cancelEditing() {
    if let clearAction = field.clearAction { clearAction() } else { field.query.wrappedValue = "" }
    focused = false
    field.focusBinding?.wrappedValue = false
    dismiss?()
  }
}
#endif
