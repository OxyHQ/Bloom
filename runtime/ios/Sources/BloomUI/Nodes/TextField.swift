// `TextField($draft, "Write")`: a single-line field, body text in `text` over the input fill.
// The field's chrome (focus ring, clear button, the input group) is a follow-up.
#if canImport(SwiftUI)
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

public struct TextField: View {
  @Binding var text: String
  let placeholder: String
  private var prompt: String?
  private var capitalization: Tokens.Autocapitalize?
  private var correction: Bool?
  private var fieldShape: Tokens.FieldShape = .rounded
  private var fieldSize: Tokens.ControlSize?
  private var floating = false
  private var isDisabled = false
  private var isInvalid = false
  private var content: Tokens.ContentType?
  private var submit: Tokens.SubmitLabel?
  private var onSubmitAction: (@MainActor () -> Void)?
  private var focusOnAppear = false
  private var limit: Int?
  private var keyboardType: Tokens.Keyboard?
  private var lines: Int?
  private var readOnly = false
  /// `.icon(.search)`, `.trailingIcon(…)`: a glyph in the field before or after the text, in the muted ink.
  private var leadingGlyph: Glyph?
  private var trailingGlyph: Glyph?
  /// `.prefix("@")`, `.suffix("kg")`: text drawn before and after what is typed, in the muted ink.
  private var prefixText: String?
  private var suffixText: String?
  /// `.caret($at)`: the caret in UTF-16 units, the draft's end after each edit (`TextEditor`'s).
  private var caretBinding: Binding<Int>?
  /// `.onKeyCommand { key in … }`: a hardware ArrowUp, ArrowDown, Enter, Tab or Escape before the field; `true` takes it.
  private var keyCommand: (@MainActor (String) -> Bool)?
  /// `.focused($typing)`: the field's focus, both ways (the app's Bool, SwiftUI's focus state kept equal to it).
  private var focusBinding: Binding<Bool>?
  /// `.font("24")`, `.font(.title2)`, `.font(.mono)`: the words typed and the prompt in that size or step and face, the body's by default.
  private var type = BloomInk()
  /// `.textAlign(.center)`: where the words typed sit in the field.
  private var alignment: Tokens.TextAlign?
  @FocusState private var focused: Bool
  @Environment(\.bloomPalette) private var palette
  /// `.tracking(.widest)` around the field (a text trait the chain hands down): the letter spacing of the words typed and the prompt.
  @Environment(\.bloomInk) private var ink

  public init(_ text: Binding<String>, _ placeholder: String = "") {
    self._text = text
    self.placeholder = placeholder
  }

  public var body: some View {
    let limit = self.limit
    let bound = Binding(get: { text }, set: { text = BloomInputText.limited($0, to: limit) })
    let label = prompt ?? placeholder
    // `.floatingLabel()`: the label still names the field, its prompt is empty: the label is drawn in the field instead (`FloatingFieldLabel`).
    let shown = floating ? SwiftUI.Text(verbatim: "") : nil
    SwiftUI.HStack(spacing: 8) {
    if let leadingGlyph { Icon(leadingGlyph).size(.sm).bloomForeground(BloomColor(.muted)) }
    if let prefixText { SwiftUI.Text(verbatim: prefixText).font(BloomTextStyle.step(.body).font).foregroundStyle(palette.color(.muted)) }
    Group {
      if let lines, lines > 1 {
        SwiftUI.TextField(label, text: bound, prompt: shown, axis: .vertical).lineLimit(1...lines)
      } else {
        SwiftUI.TextField(label, text: bound, prompt: shown)
      }
    }
    .font(type.fieldStyle.font)
    // A code box's wide tracking (`.tracking(.widest)`, an em of the words' size, or points), as a text draws it.
    .tracking(CGFloat(ink.tracking?.resolved(for: type.fieldStyle.size) ?? 0))
    .multilineTextAlignment(alignment?.lines ?? .leading)
    .foregroundStyle(palette.color(.foreground))
    .focused($focused)
    .submitLabel(bloomSubmitLabel(submit))
    .onSubmit { onSubmitAction?() }
    .modifier(BloomSecureTraits(capitalization: capitalization, correction: correction, content: content))
    .modifier(KeyboardKind(kind: keyboardType))
    .modifier(FloatingFieldLabel(label: label, on: floating, floated: focused || !text.isEmpty))
    .disabled(readOnly)
    .onChange(of: text) { _, now in caretBinding?.wrappedValue = now.utf16.count }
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
    if let suffixText { SwiftUI.Text(verbatim: suffixText).font(BloomTextStyle.step(.body).font).foregroundStyle(palette.color(.muted)) }
    if let trailingGlyph { Icon(trailingGlyph).size(.sm).bloomForeground(BloomColor(.muted)) }
    }
    .modifier(BloomFieldShell(shape: fieldShape, invalid: isInvalid, disabled: isDisabled, size: fieldSize))
    .onAppear { if focusOnAppear || focusBinding?.wrappedValue == true { focused = true } }
    .onChange(of: focused) { _, now in if let focusBinding, focusBinding.wrappedValue != now { focusBinding.wrappedValue = now } }
    .onChange(of: focusBinding?.wrappedValue ?? false) { _, want in if focused != want { focused = want } }
  }

  public func bloomFont(_ value: Tokens.Font) -> Self { var f = self; f.type.setFont(value); return f }
  public func bloomFont(_ points: Double) -> Self { var f = self; f.type.pointSize = points; return f }
  public func textAlign(_ value: Tokens.TextAlign) -> Self { var f = self; f.alignment = value; return f }
  public func placeholder(_ value: String) -> Self { var f = self; f.prompt = value; return f }
  /// `.placeholder(none)`: no hint in the empty field (not even the label's).
  @_disfavoredOverload public func placeholder(_ value: String?) -> Self { var f = self; f.prompt = value ?? ""; return f }
  public func prefix(_ value: String) -> Self { var f = self; f.prefixText = value; return f }
  public func suffix(_ value: String) -> Self { var f = self; f.suffixText = value; return f }
  public func caret(_ value: Binding<Int>) -> Self { var f = self; f.caretBinding = value; return f }
  public func onKeyCommand(_ handler: @escaping @MainActor (String) -> Bool) -> Self { var f = self; f.keyCommand = handler; return f }
  public func autocapitalize(_ value: Tokens.Autocapitalize) -> Self { var f = self; f.capitalization = value; return f }
  public func shape(_ value: Tokens.FieldShape) -> Self { var f = self; f.fieldShape = value; return f }
  public func autocorrect(_ enabled: Bool) -> Self { var f = self; f.correction = enabled; return f }
  /// `.floatingLabel()`: the label sits in the field where the text starts and floats up as a caption while the field has focus or text.
  public func floatingLabel(_ value: Bool = true) -> Self { var f = self; f.floating = value; return f }
  public func bloomDisabled(_ value: Bool = true) -> Self { var f = self; f.isDisabled = value; return f }
  public func invalid(_ value: Bool = true) -> Self { var f = self; f.isInvalid = value; return f }
  public func contentType(_ value: Tokens.ContentType) -> Self { var f = self; f.content = value; return f }
  public func textContentType(_ value: Tokens.ContentType) -> Self { contentType(value) }
  public func submitLabel(_ value: Tokens.SubmitLabel) -> Self { var f = self; f.submit = value; return f }
  public func onSubmit(_ action: @escaping @MainActor () -> Void) -> Self { var f = self; f.onSubmitAction = action; return f }
  public func autoFocus(_ value: Bool = true) -> Self { var f = self; f.focusOnAppear = value; return f }
  public func maxLength(_ value: Int) -> Self { var f = self; f.limit = value; return f }
  public func maxLength(_ value: Double) -> Self { maxLength(Int(value)) }
  public func keyboard(_ value: Tokens.Keyboard) -> Self { var f = self; f.keyboardType = value; return f }
  /// `.inputMode(.numeric)`: the web's `inputmode`, the keyboard it asks for (`.keyboard`'s).
  public func inputMode(_ value: Tokens.InputMode) -> Self {
    let keyboard: Tokens.Keyboard = switch value {
    case .numeric: .numberPad
    case .decimal: .decimalPad
    case .tel: .phonePad
    case .email: .emailAddress
    case .url: .url
    case .search: .webSearch
    case .none, .text: .default
    }
    return self.keyboard(keyboard)
  }
  public func focused(_ binding: Binding<Bool>) -> Self { var f = self; f.focusBinding = binding; return f }
  /// `.multiline(4)`: grows to that many lines.
  public func multiline(_ lines: Int = 4) -> Self { var f = self; f.lines = lines; return f }
  public func editable(_ value: Bool = true) -> Self { var f = self; f.readOnly = !value; return f }
  public func icon(_ value: Glyph?) -> Self { var f = self; f.leadingGlyph = value; return f }
  public func trailingIcon(_ value: Glyph?) -> Self { var f = self; f.trailingGlyph = value; return f }
  public func size(_ value: Tokens.ControlSize) -> Self { var f = self; f.fieldSize = value; return f }
}

extension BloomInk {
  /// `.font(…)` on a field: a face keeps the size, a size or a step replaces the one before.
  mutating func setFont(_ value: Tokens.Font) {
    if value.isFace { face = value } else { font = value; pointSize = nil }
  }

  /// The words typed in a field and its prompt: its `.font` over the body's (a size, a step, a face that keeps the size), as a
  /// text's own.
  var fieldStyle: BloomTextStyle {
    var style = BloomTextStyle.step(font ?? .body)
    if let pointSize { style.size = pointSize }
    return style.inFace(face)
  }
}

/// `.keyboard(.emailAddress)`: the system keyboard for the field's text (a `TextEditor`'s too).
struct KeyboardKind: ViewModifier {
  let kind: Tokens.Keyboard?
  func body(content: Content) -> some View {
    #if canImport(UIKit)
    let type: UIKeyboardType = switch kind {
    case .emailAddress?: .emailAddress
    case .numeric?: .numbersAndPunctuation
    case .numberPad?: .numberPad
    case .decimalPad?: .decimalPad
    case .phonePad?: .phonePad
    case .url?: .URL
    case .webSearch?: .webSearch
    default: .default
    }
    content.keyboardType(type)
    #else
    content
    #endif
  }
}

/// A text field's floating label (`.floatingLabel()`, the old kit's `FloatingLabelInput`): the field is taller to hold the caption (25 above the
/// text, 7 under it) and the label is drawn over it 6 in from the shell's edge: the body's 14 in the muted colour 16 down at rest, a 12 caption
/// 5 from the top while the field has focus or text, over the kit's fast 150 ms (none with reduced motion). It is hidden from VoiceOver: the field
/// is named by it.
struct FloatingFieldLabel: ViewModifier {
  let label: String
  let on: Bool
  let floated: Bool
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  func body(content: Content) -> some View {
    if on {
      content
        .padding(.top, 25)
        .padding(.bottom, 7)
        .overlay(alignment: .topLeading) {
          SwiftUI.Text(verbatim: label)
            .font(.system(size: floated ? 12 : 14, weight: .medium))
            .foregroundStyle(palette.color(.muted))
            .lineLimit(1)
            .padding(.top, floated ? 5 : 16)
            .offset(x: -6)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: floated)
        }
    } else {
      content
    }
  }
}
#endif
