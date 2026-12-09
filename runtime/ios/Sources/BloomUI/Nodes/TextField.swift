// `TextField($draft, "Write")`: a single-line field, body text in `text` over the input fill.
// The field's chrome (focus ring, clear button, the input group) is a follow-up.
#if canImport(SwiftUI)
import SwiftUI

public struct TextField: View {
  @Binding var text: String
  let placeholder: String
  private var capitalization: Tokens.Autocapitalize?
  private var correction: Bool?
  private var fieldShape: Tokens.FieldShape = .rounded
  private var floating = false
  @FocusState private var focused: Bool
  @Environment(\.bloomPalette) private var palette

  public init(_ text: Binding<String>, _ placeholder: String = "") {
    self._text = text
    self.placeholder = placeholder
  }

  public var body: some View {
    // `.floatingLabel()`: the label still names the field, its prompt is empty: the label is drawn in the field instead (`FloatingFieldLabel`).
    let field = SwiftUI.TextField(placeholder, text: $text, prompt: floating ? SwiftUI.Text(verbatim: "") : nil)
      .font(BloomTextStyle.step(.body).font)
      .foregroundStyle(palette.color(.foreground))
      .focused($focused)
      .modifier(FloatingFieldLabel(label: placeholder, on: floating, floated: focused || !text.isEmpty))
      .padding(.horizontal, 12)
      .frame(minHeight: 36)
      .background(
        palette.color(.input),
        // `.shape(.pill)`: a capsule (the kit's `radius={999}`), else the field's 12.
        in: fieldShape == .pill ? AnyShape(Capsule()) : AnyShape(RoundedRectangle(cornerRadius: 12, style: .circular))
      )
    #if os(iOS)
    switch capitalization {
    case .some(.none): corrected(field.textInputAutocapitalization(.never))
    case .sentences: corrected(field.textInputAutocapitalization(.sentences))
    case .words: corrected(field.textInputAutocapitalization(.words))
    case .characters: corrected(field.textInputAutocapitalization(.characters))
    case nil: corrected(field)
    }
    #else
    corrected(field)
    #endif
  }

  @ViewBuilder private func corrected<V: View>(_ field: V) -> some View {
    if let correction { field.autocorrectionDisabled(!correction) } else { field }
  }

  public func autocapitalize(_ value: Tokens.Autocapitalize) -> Self {
    var field = self
    field.capitalization = value
    return field
  }

  public func shape(_ value: Tokens.FieldShape) -> Self {
    var field = self
    field.fieldShape = value
    return field
  }

  public func autocorrect(_ enabled: Bool) -> Self {
    var field = self
    field.correction = enabled
    return field
  }

  /// `.floatingLabel()`: the label sits in the field where the text starts and floats up as a caption while the field has focus or text.
  public func floatingLabel() -> Self {
    var field = self
    field.floating = true
    return field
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
