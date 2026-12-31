// The same bound search field can stand alone or occupy a destination's native toolbar.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

public struct Search: View {
  let query: Binding<String>
  private(set) var prompt = ""
  private(set) var spoken: String?
  private(set) var canCollapse = false
  private(set) var clearAction: (() -> Void)?
  private(set) var submitAction: (() -> Void)?
  private(set) var focusBinding: Binding<Bool>?
  private(set) var caretBinding: Binding<Int>?
  private(set) var returnKey: SwiftUI.SubmitLabel = .search
  private(set) var capitalization: Tokens.Autocapitalize? = .some(.none)
  private(set) var correction: Bool? = false
  private(set) var isEditable = true
  @State private var expanded = false

  public init(_ query: Binding<String>) { self.query = query }

  public func bloomLabel(_ value: String) -> Self { var field = self; field.spoken = value; return field }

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

  /// The selection's upper bound, in UTF-16 code units.
  public func caret(_ value: Binding<Int>) -> Self {
    var copy = self; copy.caretBinding = value; return copy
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

  func clearQuery() {
    guard isEditable else { return }
    if let clearAction { clearAction() } else { query.wrappedValue = "" }
    // Cancel can remove the editor before SwiftUI reports the empty selection.
    if let caretBinding, query.wrappedValue.isEmpty, caretBinding.wrappedValue != 0 {
      caretBinding.wrappedValue = 0
    }
  }

  var accessibleName: SwiftUI.Text { spoken.map { SwiftUI.Text(verbatim: $0) } ?? accessiblePrompt }

  var accessiblePrompt: SwiftUI.Text {
    SwiftUI.Text(verbatim: prompt.isEmpty ? spoken ?? String.common(.search) : prompt)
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
    .accessibilityLabel(field.accessibleName)
  }
}

struct BoundSearchField: View {
  let field: Search
  let focusOnOpen: Bool
  let dismiss: (() -> Void)?
  @Environment(\.bloomFloatingBottomToolbarInput) private var floatingBottomToolbar
  @Environment(\.bloomControlSize) private var inheritedSize
  @FocusState private var focused: Bool

  // Reserve the action's height before typing so the first letter never shifts the results.
  private var controlHeight: CGFloat {
    BloomInputMetrics.height(floatingBottomToolbar ? .lg : inheritedSize, adaptive: true)
  }

  @ViewBuilder private var editor: some View {
    #if os(iOS) || os(macOS) || os(visionOS)
    if #available(iOS 18, macOS 15, visionOS 2, *), let caret = field.caretBinding {
      SearchCaretEditor(
        text: field.query, caret: caret, prompt: field.accessiblePrompt,
        focused: focused, requestedFocus: focusOnOpen || field.focusBinding?.wrappedValue == true
      )
    } else {
      plainEditor
    }
    #else
    plainEditor
    #endif
  }

  @ViewBuilder private var plainEditor: some View {
    let plain = SwiftUI.TextField("", text: field.query, prompt: field.accessiblePrompt)
    if let caret = field.caretBinding {
      // Older SwiftUI fields do not expose selection. As in TextField and
      // TextEditor, report the end after an edit without moving the cursor.
      plain.onChange(of: field.query.wrappedValue) { _, text in
        if caret.wrappedValue != text.utf16.count { caret.wrappedValue = text.utf16.count }
      }
    } else {
      plain
    }
  }

  @ViewBuilder var body: some View {
    let control = SwiftUI.HStack(spacing: 8) {
      SwiftUI.Image(systemName: "magnifyingglass").foregroundStyle(.secondary).accessibilityHidden(true)
      editor
        .textFieldStyle(.plain)
        .modifier(BloomSecureTraits(capitalization: field.capitalization, correction: field.correction, content: nil))
        .disabled(!field.isEditable)
        .submitLabel(field.returnKey)
        .onSubmit { field.submitAction?() }
        .focused($focused)
        .accessibilityLabel(field.accessibleName)
        .layoutPriority(1)
      // Dismissing the keyboard leaves the filter and an accessible way to clear it.
      // While editing the floating toolbar already owns a separate Cancel button.
      if (!floatingBottomToolbar || !focused) && !field.query.wrappedValue.isEmpty {
        SwiftUI.Button {
          field.clearQuery()
          focused = true
        } label: {
          SwiftUI.Image(systemName: "xmark.circle.fill")
            .frame(minWidth: controlHeight, minHeight: controlHeight)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!field.isEditable)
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
    .frame(minHeight: controlHeight)
    .onAppear { if focusOnOpen || field.focusBinding?.wrappedValue == true { focused = true } }
    .onChange(of: focused) { _, value in
      if field.focusBinding?.wrappedValue != value { field.focusBinding?.wrappedValue = value }
    }
    .onChange(of: field.focusBinding?.wrappedValue) { _, value in
      if let value, value != focused { focused = value }
    }
    let plate = Group {
      if floatingBottomToolbar {
        SwiftUI.HStack(spacing: Tokens.Space.sm.value) {
          control.padding(.horizontal, 14)
            .frame(maxWidth: .infinity)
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
    field.clearQuery()
    focused = false
    field.focusBinding?.wrappedValue = false
    dismiss?()
  }
}

#if os(iOS) || os(macOS) || os(visionOS)
@available(iOS 18, macOS 15, visionOS 2, *)
struct SearchCaretEditor: View {
  @Binding var text: String
  @Binding var caret: Int
  let prompt: SwiftUI.Text
  let focused: Bool
  let requestedFocus: Bool
  @State private var selection: SwiftUI.TextSelection?

  var body: some View {
    SwiftUI.TextField("", text: $text, selection: $selection, prompt: prompt)
      .onChange(of: focused, initial: true) { _, active in
        guard active else { return }
        // AppKit selects everything on programmatic focus, even when the
        // previous caret was at the end. A tap should keep its own selection.
        if requestedFocus { move() } else { report() }
      }
      .onChange(of: caret) { _, requested in
        // Echoing the endpoint reported by the editor would collapse its
        // selection and disturb marked text during composition.
        if focused && Self.end(selection, in: text) != requested { move() }
      }
      .onChange(of: selection) { _, _ in report() }
      // An input method can publish the new endpoint before the replacement
      // text. Resolve it again once the corresponding text is available.
      .onChange(of: text) { _, _ in report() }
  }

  private func report() {
    guard focused, let end = text.isEmpty ? 0 : Self.end(selection, in: text) else { return }
    if caret != end { caret = end }
  }

  private func move() {
    selection = SwiftUI.TextSelection(insertionPoint: Self.index(caret, in: text))
  }

  static func index(_ offset: Int, in text: String) -> String.Index {
    let units = text.utf16
    let point = units.index(units.startIndex, offsetBy: max(0, offset), limitedBy: units.endIndex) ?? units.endIndex
    // An external offset may split a surrogate pair or a composed character.
    return String.Index(point, within: text) ?? text.indices.last { $0 < point } ?? text.startIndex
  }

  static func end(_ selection: SwiftUI.TextSelection?, in text: String) -> Int? {
    guard let selection else { return nil }
    let end: String.Index
    switch selection.indices {
    case .selection(let range): end = range.upperBound
    case .multiSelection(let ranges):
      guard let last = ranges.ranges.last else { return nil }
      end = last.upperBound
    @unknown default: return nil
    }
    guard end <= text.endIndex else { return nil }
    // Native fields can supply a UTF-16 index ahead of the new text. A
    // String.Index comparison alone doesn't catch it in a UTF-8 string.
    let count = text.utf16.count
    if end > text.utf8.index(text.startIndex, offsetBy: count) {
      // Allow conversion in either encoding, then discard a future endpoint.
      let buffer = text + String(repeating: " ", count: text.utf8.count - count)
      guard let index = end.samePosition(in: buffer.utf16) else { return nil }
      let offset = index.utf16Offset(in: buffer)
      return offset <= count ? offset : nil
    }
    return end.samePosition(in: text.utf16)?.utf16Offset(in: text)
  }
}
#endif
#endif
