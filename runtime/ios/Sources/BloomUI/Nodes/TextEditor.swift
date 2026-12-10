// A vertically scrolling text field keeps its native editor, selection and full draft
// when the height policy changes. The line limit measures the viewport, not the text.
#if canImport(SwiftUI)
import SwiftUI

public struct TextEditor: View {
  @Binding private var draft: String
  @Environment(\.bloomPalette) private var palette
  private let label: String
  private var hint: String?
  private var disabled = false
  private var minimumRows = 3
  private var maximumRows: Int?
  private var grows = false
  private var floating = false
  /// `.maxLength(n)`: the draft holds that many characters at most.
  private var limit: Int?
  /// `.invalid()`: the field on the error's subtle fill.
  private var isInvalid = false
  private var focusOnAppear = false
  private var focusBinding: Binding<Bool>?
  private var capitalization: Tokens.Autocapitalize?
  private var correction: Bool?
  @FocusState private var focused: Bool

  public init(_ draft: Binding<String>, _ label: String = "") {
    self._draft = draft
    self.label = label
  }

  public func placeholder(_ text: String) -> Self {
    var copy = self
    copy.hint = text
    return copy
  }

  public func rows(_ count: Int) -> Self {
    var copy = self
    copy.minimumRows = max(1, count)
    return copy
  }

  public func autoResize(_ maxRows: Int? = nil) -> Self {
    var copy = self
    copy.grows = true
    copy.maximumRows = maxRows.map { max(1, $0) }
    return copy
  }

  public func bloomDisabled(_ disabled: Bool = true) -> Self {
    var copy = self
    copy.disabled = disabled
    return copy
  }

  /// `.floatingLabel()`: the label sits in the editor where the text starts and floats up as a caption while it has focus or text.
  public func floatingLabel() -> Self {
    var copy = self
    copy.floating = true
    return copy
  }

  public var body: some View {
    let limit = grows ? maximumRows ?? Int.max : minimumRows
    let cap = self.limit
    let bound = Binding(get: { draft }, set: { text in draft = cap.map { max in String(text.prefix(max)) } ?? text })
    SwiftUI.TextField(label, text: bound, prompt: floating ? nil : hint.map { SwiftUI.Text(verbatim: $0) }, axis: .vertical)
      .textFieldStyle(.plain)
      .font(BloomTextStyle.step(.body).font)
      .foregroundStyle(palette.color(.foreground))
      .lineLimit(minimumRows...max(minimumRows, limit))
      .focused($focused)
      .accessibilityLabel(label.isEmpty ? hint ?? "" : label)
      .modifier(FloatingFieldLabel(label: label, on: floating, floated: focused || !draft.isEmpty))
      .disabled(disabled)
      .modifier(BloomSecureTraits(capitalization: capitalization, correction: correction, content: nil))
      .onAppear { if focusOnAppear || focusBinding?.wrappedValue == true { focused = true } }
      .onChange(of: focused) { _, now in if let focusBinding, focusBinding.wrappedValue != now { focusBinding.wrappedValue = now } }
      .onChange(of: focusBinding?.wrappedValue ?? false) { _, want in if focused != want { focused = want } }
      .background { if isInvalid { RoundedRectangle(cornerRadius: 12).fill(palette.color(BloomColor(.errorSubtle))).padding(-8) } }
  }
}
extension TextEditor {
  public func maxLength(_ count: Int) -> Self { var copy = self; copy.limit = count; return copy }
  public func invalid(_ value: Bool = true) -> Self { var copy = self; copy.isInvalid = value; return copy }
  public func autoFocus(_ value: Bool = true) -> Self { var copy = self; copy.focusOnAppear = value; return copy }
  public func focused(_ binding: Binding<Bool>) -> Self { var copy = self; copy.focusBinding = binding; return copy }
  public func autocapitalize(_ value: Tokens.Autocapitalize) -> Self { var copy = self; copy.capitalization = value; return copy }
  public func autocorrect(_ value: Bool) -> Self { var copy = self; copy.correction = value; return copy }
  /// What the system's text view decides itself here (its size, a resize handle, a counter), kept so a chain compiles.
  public func size(_ value: Tokens.ControlSize) -> Self { self }
  public func required(_ value: Bool = true) -> Self { self }
  public func showCount(_ value: Bool = true) -> Self { self }
  public func description(_ value: String?) -> Self { self }
  public func keyboard(_ value: Tokens.Keyboard) -> Self { self }
  public func maxLength(_ count: Double) -> Self { maxLength(Int(count)) }
}
#endif
