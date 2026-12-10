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

  /// `.menuWidth(…)`: the system menu sizes itself.
  public func menuWidth(_ points: Double) -> Self { self }

  /// `.menuStyle(.dropdown)`: how a menu is drawn elsewhere (a dropdown, a sheet). A native menu is the system's, whatever the style.
  public func menuStyle(_ style: Tokens.MenuStyle) -> Self { self }
}

public struct BloomMenuItem: View {
  private let title: String
  private var action: @MainActor () -> Void = {}
  private var remainsOpen = false
  private var destructiveRole = false
  private var unavailable = false
  private var glyph: Glyph?
  /// `.checked(on)`: the row is the chosen one of its group (the system's checkmark).
  private var isChecked: Bool?
  /// `.subtitle(…)`: the line under the title.
  private var detail: String?

  public init(_ title: String) { self.title = title }

  public var body: some View {
    let command = SwiftUI.Button(role: destructiveRole ? .destructive : nil, action: action) {
      if isChecked == true {
        SwiftUI.Label { rowText } icon: { SwiftUI.Image(systemName: "checkmark") }
      } else if detail != nil {
        if let glyph, let image = bloomMenuGlyphImage(glyph) {
          SwiftUI.Label { rowText } icon: { image }
        } else {
          rowText
        }
      } else {
        BloomMenuRowLabel(title: title, glyph: glyph)
      }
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
  /// `.icon(.camera)`: the row's glyph (Menus.swift's `BloomMenuRowLabel`).
  public func icon(_ value: Glyph) -> Self { var row = self; row.glyph = value; return row }
  public func icon(_ value: Glyph?) -> Self { var row = self; row.glyph = value; return row }
  public func checked(_ value: Bool = true) -> Self { var row = self; row.isChecked = value; return row }
  public func bloomSubtitle(_ value: String?) -> Self { var row = self; row.detail = value; return row }
  /// A native menu's rows draw their glyph at the system's size and tint, whatever these say.
  public func iconSize(_ value: Tokens.IconSize) -> Self { self }
  public func iconForeground(_ value: BloomColor) -> Self { self }
  public func tag(_ value: String) -> Self { self }
  public func shortcut(_ value: String) -> Self { self }
  public func bloomTestID(_ value: String) -> Self { self }

  /// The title, and the subtitle under it when there is one.
  @ViewBuilder private var rowText: some View {
    if let detail {
      SwiftUI.Text(verbatim: title)
      SwiftUI.Text(verbatim: detail)
    } else {
      SwiftUI.Text(verbatim: title)
    }
  }
}
#endif
