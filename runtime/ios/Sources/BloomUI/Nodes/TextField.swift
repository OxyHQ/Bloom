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
  @Environment(\.bloomPalette) private var palette

  public init(_ text: Binding<String>, _ placeholder: String = "") {
    self._text = text
    self.placeholder = placeholder
  }

  public var body: some View {
    let field = SwiftUI.TextField(placeholder, text: $text)
      .font(BloomTextStyle.step(.body).font)
      .foregroundStyle(palette.color(.foreground))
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
}
#endif
