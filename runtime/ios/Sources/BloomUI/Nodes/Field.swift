#if canImport(SwiftUI)
import SwiftUI

extension EnvironmentValues {
  @Entry var bloomFieldError: String? = nil
}

/// A label and one control, or a named group of controls. Changing a validation
/// message only updates the hint and the inherited error state.
public struct Field<Content: View>: View {
  private let label: String?
  private let content: Content
  private var detail: String?
  private var issue: String?
  private var isRequired = false
  private var isMultiple = false
  private var isDisabled = false
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomFieldError) private var enclosingError
  @Environment(\.isEnabled) private var enabled

  public init(_ label: String? = nil, @ViewBuilder content: () -> Content) {
    self.label = label
    self.content = content()
  }

  public func description(_ text: String?) -> Self { var f = self; f.detail = text; return f }
  public func error(_ text: String?) -> Self { var f = self; f.issue = text?.isEmpty == false ? text : nil; return f }
  public func required(_ value: Bool = true) -> Self { var f = self; f.isRequired = value; return f }
  public func multiple(_ value: Bool = true) -> Self { var f = self; f.isMultiple = value; return f }
  public func bloomDisabled(_ value: Bool = true) -> Self { var f = self; f.isDisabled = value; return f }

  var hint: String? { issue ?? detail }
  var spokenLabel: String? { label.map { isRequired ? "\($0) *" : $0 } }
  var individualLabel: String? { isMultiple ? nil : spokenLabel }

  public var body: some View {
    SwiftUI.VStack(alignment: .leading, spacing: 5) {
      if let label {
        SwiftUI.HStack(spacing: 4) {
          SwiftUI.Text(verbatim: label).foregroundStyle(palette.color(.foreground))
          if isRequired { SwiftUI.Text("*").foregroundStyle(palette.color(.errorText)) }
        }
        .font(BloomTextStyle.step(.body2, weight: 500).font)
        .opacity(enabled && !isDisabled ? 1 : 0.5)
        .accessibilityHidden(true)
      }
      if isMultiple {
        content.accessibilityElement(children: .contain).bloomLabel(spokenLabel)
      } else {
        content.bloomLabel(individualLabel)
      }
      if let hint, !hint.isEmpty {
        SwiftUI.Text(verbatim: hint)
          .font(BloomTextStyle.step(.caption1, weight: 500).font)
          .foregroundStyle(palette.color(BloomColor(issue == nil ? .muted : .errorText)))
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .environment(\.bloomFieldError, issue ?? enclosingError)
    .disabled(isDisabled)
    .onChange(of: issue) { _, message in
      if let message { AccessibilityNotification.Announcement(message).post() }
    }
  }
}
#endif
