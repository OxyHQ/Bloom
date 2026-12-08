#if canImport(SwiftUI)
import SwiftUI

private struct MenuLabelKey: EnvironmentKey { static let defaultValue = false }

extension EnvironmentValues {
  var bloomMenuLabel: Bool {
    get { self[MenuLabelKey.self] }
    set { self[MenuLabelKey.self] = newValue }
  }
}

/// Apple's menu owns presentation, keyboard commands and dismissal. The authored trigger
/// draws its regular Bloom face without nesting a second interactive button inside the label.
public struct BloomPlatformMenu<Trigger: View, Rows: View>: View {
  private let trigger: Trigger
  private let rows: () -> Rows

  public init(_ trigger: Trigger, @ViewBuilder rows: @escaping () -> Rows) {
    self.trigger = trigger
    self.rows = rows
  }

  public var body: some View {
    SwiftUI.Menu(content: rows) {
      trigger.environment(\.bloomMenuLabel, true)
    }
    .menuIndicator(.hidden)
    .buttonStyle(.plain)
  }
}

public struct BloomMenuItem: View {
  private let title: String
  private var action: @MainActor () -> Void = {}
  private var remainsOpen = false
  private var destructiveRole = false
  private var unavailable = false

  public init(_ title: String) { self.title = title }

  public var body: some View {
    let command = SwiftUI.Button(role: destructiveRole ? .destructive : nil, action: action) {
      SwiftUI.Text(verbatim: title)
    }.disabled(unavailable)
    #if os(iOS)
    command.menuActionDismissBehavior(remainsOpen ? .disabled : .automatic)
    #else
    command
    #endif
  }

  public func bloomOnPress(_ run: @escaping @MainActor () -> Void) -> Self {
    var row = self; row.action = run; return row
  }
  public func keepOpen() -> Self { var row = self; row.remainsOpen = true; return row }
  public func destructive() -> Self { var row = self; row.destructiveRole = true; return row }
  public func bloomDisabled(_ value: Bool = true) -> Self { var row = self; row.unavailable = value; return row }
}
#endif
