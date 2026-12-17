#if canImport(SwiftUI)
import Bloom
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
    // A control: a row's press drawn over it lets its touch through (`NestedPress.swift`).
    .bloomControlFrame()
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
  private var tagValue: String?
  /// `.leadingView(AgentAvatar(…))`: a view of the app in the glyph's place, drawn as the picture the system's row shows.
  private var leading: AnyView?
  @Environment(\.bloomMenuSelection) private var selection
  @Environment(\.bloomRecipe) private var recipe
  @Environment(\.bloomPalette) private var palette

  public init(_ title: String) { self.title = title }

  private var chosen: Bool {
    if let tagValue, let selection { return selection.wrappedValue == tagValue }
    return isChecked == true
  }

  public var body: some View {
    let run = action
    let command = SwiftUI.Button(role: destructiveRole ? .destructive : nil, action: {
      if let tagValue, let selection { selection.wrappedValue = tagValue }
      run()
    }) {
      if chosen {
        SwiftUI.Label { rowText } icon: { SwiftUI.Image(systemName: "checkmark") }
      } else if let leading, let image = bloomMenuViewImage(leading, recipe: recipe, palette: palette) {
        SwiftUI.Label { rowText } icon: { image }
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
  /// `.tag(value)`: the row's value in a `Section { … }.selection(binding)`: checked when it is the chosen one, a press chooses it.
  public func tag(_ value: String) -> Self { var row = self; row.tagValue = value; return row }
  public func shortcut(_ value: String) -> Self { self }
  /// `.avatar(DestinationAvatar(…), .squircle)`: a picture in the glyph's place, which the system's menu has no room for: its rows
  /// draw their title and subtitle, and the picture is not drawn.
  public func avatar(_ value: DestinationAvatar?, _ shape: Tokens.ShapeName? = nil) -> Self { self }
  public func bloomTestID(_ value: String) -> Self { self }
  /// `.leadingView(AgentAvatar(…))`: the view in the glyph's place, the system's row drawing it as a picture (its own colours).
  public func leadingView<V: View>(_ view: V) -> Self { var row = self; row.leading = AnyView(view); return row }
  public func leadingView<V: View>(@ViewBuilder _ view: () -> V) -> Self { leadingView(view()) }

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


#if canImport(SwiftUI)
private struct BloomMenuSelectionKey: EnvironmentKey {
  static let defaultValue: Binding<String>? = nil
}

extension EnvironmentValues {
  /// The value a menu `Section`'s tagged rows choose (`.selection(binding)`).
  var bloomMenuSelection: Binding<String>? {
    get { self[BloomMenuSelectionKey.self] }
    set { self[BloomMenuSelectionKey.self] = newValue }
  }
}

/// A menu's group of rows (`Section { Item(…).tag(…) }.selection(binding)`): the system's menu section, its tagged rows a radio
/// group when it has a selection.
public struct Section<Content: View>: View {
  private let content: Content
  private var chosen: Binding<String>?
  private var heading: String?

  public init(@ViewBuilder _ content: () -> Content) { self.content = content() }

  @ViewBuilder public var body: some View {
    if let heading {
      SwiftUI.Section(heading) { content.environment(\.bloomMenuSelection, chosen) }
    } else {
      SwiftUI.Section { content.environment(\.bloomMenuSelection, chosen) }
    }
  }

  public func selection(_ value: Binding<String>) -> Self { var s = self; s.chosen = value; return s }

  /// `.selection(binding)` of a value that may be none: no row chosen while it is.
  public func selection(_ value: Binding<String?>) -> Self {
    selection(Binding<String>(get: { value.wrappedValue ?? "" }, set: { value.wrappedValue = $0 }))
  }

  /// `.title("Upload date")`: the section's heading in the menu.
  public func bloomTitle(_ value: String) -> Self { var s = self; s.heading = value; return s }
}
#endif
