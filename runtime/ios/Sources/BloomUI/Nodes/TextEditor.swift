// A vertically scrolling text field keeps its native editor, selection and full draft
// when the height policy changes. The line limit measures the viewport, not the text.
#if canImport(SwiftUI)
import SwiftUI

public struct TextEditor: View {
  @Binding private var draft: String
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomFieldError) private var fieldError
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
  /// `.focusWhenPresented()`: the focus on appearing waits for the sheet the editor is in to finish opening ([FocusWhenPresented]).
  private var waitsForSheet = false
  private var focusBinding: Binding<Bool>?
  private var capitalization: Tokens.Autocapitalize?
  private var correction: Bool?
  /// `.keyboard(.emailAddress)`: the keyboard it asks for, as a `TextField`'s.
  private var keyboardType: Tokens.Keyboard?
  /// `.textAlign(.center)`: the lines in the editor (a story's words).
  private var alignment: Tokens.TextAlign = .start
  /// `.font(.lg)`, `.font(.mono)`: the words typed, as `TextField`'s (the body's by default).
  private var type = BloomInk()
  /// `.caret($at)`: where the caret stands, in UTF-16 units (the web's `selectionStart`): the draft's end after each edit, as
  /// SwiftUI's vertical field before iOS 18 reports no selection.
  private var caretBinding: Binding<Int>?
  /// `.onKeyCommand { key in … }`: a hardware ArrowUp, ArrowDown, Enter, Tab or Escape before the editor; `true` takes it.
  private var keyCommand: (@MainActor (String) -> Bool)?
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
      .font(type.fieldStyle.font)
      .foregroundStyle(palette.color(.foreground))
      .lineLimit(minimumRows...max(minimumRows, limit))
      .multilineTextAlignment(alignment.lines)
      .onChange(of: draft) { _, text in caretBinding?.wrappedValue = text.utf16.count }
      .onKeyPress(keys: [.upArrow, .downArrow, .return, .tab, .escape]) { press in
        guard let keyCommand else { return .ignored }
        let name = switch press.key {
        case .upArrow: "ArrowUp"
        case .downArrow: "ArrowDown"
        case .return: "Enter"
        case .tab: "Tab"
        default: "Escape"
        }
        return keyCommand(name) ? .handled : .ignored
      }
      .focused($focused)
      .accessibilityLabel(label.isEmpty ? hint ?? "" : label)
      .modifier(FloatingFieldLabel(label: label, on: floating, floated: focused || !draft.isEmpty))
      .disabled(disabled)
      .modifier(BloomSecureTraits(capitalization: capitalization, correction: correction, content: nil))
      .modifier(KeyboardKind(kind: keyboardType))
      .onAppear { if (focusOnAppear && !waitsForSheet) || focusBinding?.wrappedValue == true { focused = true } }
      .modifier(FocusWhenPresented(enabled: focusOnAppear && waitsForSheet) { focused = true })
      .onChange(of: focused) { _, now in if let focusBinding, focusBinding.wrappedValue != now { focusBinding.wrappedValue = now } }
      .onChange(of: focusBinding?.wrappedValue ?? false) { _, want in if focused != want { focused = want } }
      .background { if isInvalid || fieldError != nil { RoundedRectangle(cornerRadius: 12).fill(palette.color(BloomColor(.errorSubtle))).padding(-8) } }
  }
}
extension TextEditor {
  public func maxLength(_ count: Int) -> Self { var copy = self; copy.limit = count; return copy }
  public func invalid(_ value: Bool = true) -> Self { var copy = self; copy.isInvalid = value; return copy }
  public func autoFocus(_ value: Bool = true) -> Self { var copy = self; copy.focusOnAppear = value; return copy }
  public func focusWhenPresented(_ value: Bool = true) -> Self {
    var copy = self
    copy.focusOnAppear = value
    copy.waitsForSheet = value
    return copy
  }
  public func focused(_ binding: Binding<Bool>) -> Self { var copy = self; copy.focusBinding = binding; return copy }
  public func autocapitalize(_ value: Tokens.Autocapitalize) -> Self { var copy = self; copy.capitalization = value; return copy }
  public func autocorrect(_ value: Bool) -> Self { var copy = self; copy.correction = value; return copy }
  public func keyboard(_ value: Tokens.Keyboard) -> Self { var copy = self; copy.keyboardType = value; return copy }
  public func textAlign(_ value: Tokens.TextAlign) -> Self { var copy = self; copy.alignment = value; return copy }
  public func bloomFont(_ value: Tokens.Font) -> Self { var copy = self; copy.type.setFont(value); return copy }
  public func bloomFont(_ points: Double) -> Self { var copy = self; copy.type.pointSize = points; return copy }
  public func caret(_ value: Binding<Int>) -> Self { var copy = self; copy.caretBinding = value; return copy }
  public func onKeyCommand(_ handler: @escaping @MainActor (String) -> Bool) -> Self { var copy = self; copy.keyCommand = handler; return copy }
  /// What the system's text view decides itself here (its size, a resize handle, a counter), kept so a chain compiles.
  public func size(_ value: Tokens.ControlSize) -> Self { self }
  public func required(_ value: Bool = true) -> Self { self }
  public func showCount(_ value: Bool = true) -> Self { self }
  public func description(_ value: String?) -> Self { self }
  public func maxLength(_ count: Double) -> Self { maxLength(Int(count)) }
}
extension Tokens.TextAlign {
  /// SwiftUI's alignment of a text's lines (`start` and `left` lead, `end` and `right` trail; a justified text leads).
  var lines: SwiftUI.TextAlignment {
    switch self {
    case .start, .left, .justify: .leading
    case .center: .center
    case .end, .right: .trailing
    }
  }
}
#endif
