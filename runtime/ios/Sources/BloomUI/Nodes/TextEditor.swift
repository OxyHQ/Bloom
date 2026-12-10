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
    SwiftUI.TextField(label, text: $draft, prompt: floating ? nil : hint.map { SwiftUI.Text(verbatim: $0) }, axis: .vertical)
      .textFieldStyle(.plain)
      .font(BloomTextStyle.step(.body).font)
      .foregroundStyle(palette.color(.foreground))
      .lineLimit(minimumRows...max(minimumRows, limit))
      .focused($focused)
      .accessibilityLabel(label.isEmpty ? hint ?? "" : label)
      .modifier(FloatingFieldLabel(label: label, on: floating, floated: focused || !draft.isEmpty))
      .disabled(disabled)
  }
}
#endif
