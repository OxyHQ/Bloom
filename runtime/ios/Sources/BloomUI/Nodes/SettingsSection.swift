#if canImport(SwiftUI)
import SwiftUI

/// A settings section's caption and optional action sit above the grouped controls.
public struct SettingsSection<Content: View>: View {
  private let label: String?
  private let content: Content
  private var detail: String?
  private var action: AnyView?
  private var inset: CGFloat = 12
  @Environment(\.bloomPalette) private var palette

  public init(_ label: String? = nil, @ViewBuilder content: () -> Content) {
    self.label = label
    self.content = content()
  }

  public var body: some View {
    SwiftUI.VStack(alignment: .leading, spacing: 8) {
      if label?.isEmpty == false || detail?.isEmpty == false || action != nil {
        SwiftUI.HStack(alignment: .bottom, spacing: 12) {
          SwiftUI.VStack(alignment: .leading, spacing: 2) {
            if let label, !label.isEmpty {
              Text(label).bloomFont(.body2).bloomWeight(.medium).bloomForeground(.muted)
                .accessibilityAddTraits(.isHeader)
            }
            if let detail, !detail.isEmpty {
              Text(detail).bloomFont(.body2).bloomForeground(.textTertiary)
            }
          }
          .padding(.horizontal, inset)
          .frame(maxWidth: .infinity, alignment: .leading)
          if let action { action }
        }
      }
      content
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  public func description(_ text: String) -> Self { var s = self; s.detail = text; return s }
  public func trailing<V: View>(_ view: V) -> Self { var s = self; s.action = AnyView(view); return s }
  public func trailing<V: View>(@ViewBuilder _ content: () -> V) -> Self { trailing(content()) }
  public func inset(_ points: Double) -> Self { var s = self; s.inset = CGFloat(points); return s }
}
#endif
