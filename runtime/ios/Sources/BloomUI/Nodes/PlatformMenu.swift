#if canImport(SwiftUI)
import Bloom
import SwiftUI

private struct ProminentMenuKey: EnvironmentKey { static let defaultValue = false }

private struct MenuLabelKey: EnvironmentKey { static let defaultValue = false }

private struct MenuPresentationKey: EnvironmentKey { static let defaultValue: Binding<Bool>? = nil }

extension EnvironmentValues {
  var bloomProminentMenu: Bool {
    get { self[ProminentMenuKey.self] }
    set { self[ProminentMenuKey.self] = newValue }
  }
  var bloomMenuPresentation: Binding<Bool>? {
    get { self[MenuPresentationKey.self] }
    set { self[MenuPresentationKey.self] = newValue }
  }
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
  private var presentation: Binding<Bool>?
  private var width: CGFloat = 288
  private var prominent = false
  @State private var expanded = false
  @Environment(\.bloomMenuSource) private var source

  public init(_ trigger: Trigger, @ViewBuilder rows: @escaping () -> Rows) {
    self.trigger = trigger
    self.rows = rows
  }

  public var body: some View {
    SwiftUI.Group {
      if let presentation = presentation ?? (prominent ? $expanded : nil) {
        // SwiftUI.Menu has no isPresented binding. The same state must pause
        // the owner (e.g. Stories) and dismiss on selection or an outside tap.
        let button = SwiftUI.Button { presentation.wrappedValue.toggle() } label: {
          trigger.environment(\.bloomMenuLabel, true)
        }
        if let source, prominent {
          button.bloomSheetMenu(source, presented: presentation, width: width) { menuBody(presentation) }
        } else {
          button.popover(isPresented: presentation) {
            menuBody(presentation).presentationCompactAdaptation(.popover)
          }
        }
      } else {
        SwiftUI.Menu(content: rows) { trigger.environment(\.bloomMenuLabel, true) }
          .menuIndicator(.hidden)
      }
    }
    .buttonStyle(.plain)
    .bloomControlFrame()
  }

  private func menuBody(_ presentation: Binding<Bool>) -> some View {
    ViewThatFits(in: .vertical) {
      panel.fixedSize(horizontal: false, vertical: true)
      SwiftUI.ScrollView { panel }
    }
    .frame(idealWidth: width, maxWidth: width)
    .environment(\.bloomMenuPresentation, presentation)
    .environment(\.bloomProminentMenu, prominent)
  }

  private var panel: some View {
    SwiftUI.VStack(alignment: .leading, spacing: CGFloat(BloomMenuMetrics.rowGap), content: rows)
      .padding(CGFloat(BloomMenuMetrics.paddingInline))
  }

  public func presented(_ binding: Binding<Bool>) -> Self {
    var menu = self; menu.presentation = binding; return menu
  }

  public func menuWidth(_ points: Double) -> Self {
    var menu = self
    if points.isFinite && points > 0 { menu.width = CGFloat(points) }
    return menu
  }

  /// Prominent actions keep the bound menu’s selection path when handed to a sheet.
  public func menuStyle(_ style: Tokens.MenuStyle) -> Self {
    var menu = self; menu.prominent = style == .prominent; return menu
  }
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
  @Environment(\.bloomMenuPresentation) private var presentation
  @Environment(\.bloomRecipe) private var recipe
  @Environment(\.bloomPalette) private var palette

  public init(_ title: String) { self.title = title }

  private var chosen: Bool {
    if let tagValue, let selection { return selection.wrappedValue == tagValue }
    return isChecked == true
  }

  func select(presentation: Binding<Bool>?, selection: Binding<String>?) {
    guard !unavailable else { return }
    if !remainsOpen { presentation?.wrappedValue = false }
    if let tagValue { selection?.wrappedValue = tagValue }
    action()
  }

  @ViewBuilder public var body: some View {
    if let presentation {
      let mark: BloomMenuMark? = tagValue != nil ? .radio(chosen) : isChecked.map(BloomMenuMark.check)
      BloomMenuRow(title, glyph: glyph, mark: mark, destructive: destructiveRole, disabled: unavailable) {
        select(presentation: presentation, selection: selection)
      }
      .content(leading: leading, subtitle: detail)
    } else {
      command
    }
  }

  @ViewBuilder private var command: some View {
    let command = SwiftUI.Button(role: destructiveRole ? .destructive : nil, action: {
      select(presentation: nil, selection: selection)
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
