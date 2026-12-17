// `Submenu` and `ContextMenu` on Apple's menu (Controls.kt's lens menu on Android): a menu's rows are the system's, so a submenu is
// the system's nested menu (one level deep, in place of the menu on a phone) and a context menu is the system's long-press menu on
// the view, which keeps its place in its stack. `Menu(trigger, rows…)` and `Item(…)` are `BloomPlatformMenu` and `BloomMenuItem`.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// A glyph as the image a system menu row draws (a menu draws an image, not a view): Bloom's 20 pt glyph, a template the menu tints.
@MainActor
func bloomMenuGlyphImage(_ glyph: Glyph) -> SwiftUI.Image? {
  let renderer = ImageRenderer(content: Icon(glyph).size(20).bloomForeground(BloomColor(.black)))
  renderer.scale = 3
  #if canImport(UIKit)
  guard let image = renderer.uiImage else { return nil }
  return SwiftUI.Image(uiImage: image).renderingMode(.template)
  #elseif canImport(AppKit)
  guard let image = renderer.nsImage else { return nil }
  return SwiftUI.Image(nsImage: image).renderingMode(.template)
  #else
  return nil
  #endif
}

/// A view of the app as the picture a system menu row draws (`Item(…).leadingView(…)`): the view in the glyph's 20 pt box, in the
/// theme of the menu's place, in its own colours (never a template the menu tints).
@MainActor
func bloomMenuViewImage(_ view: AnyView, recipe: BloomRecipe, palette: BloomPalette) -> SwiftUI.Image? {
  let renderer = ImageRenderer(
    content: view
      .frame(width: 20, height: 20)
      .environment(\.bloomRecipe, recipe)
      .environment(\.bloomPalette, palette)
  )
  renderer.scale = 3
  #if canImport(UIKit)
  guard let image = renderer.uiImage else { return nil }
  return SwiftUI.Image(uiImage: image).renderingMode(.original)
  #elseif canImport(AppKit)
  guard let image = renderer.nsImage else { return nil }
  return SwiftUI.Image(nsImage: image).renderingMode(.original)
  #else
  return nil
  #endif
}

/// A menu row's title and glyph, as the system menu lays them out.
struct BloomMenuRowLabel: View {
  let title: String
  let glyph: Glyph?

  var body: some View {
    if let glyph, let image = bloomMenuGlyphImage(glyph) {
      SwiftUI.Label { SwiftUI.Text(verbatim: title) } icon: { image }
    } else {
      SwiftUI.Text(verbatim: title)
    }
  }
}

/// `Submenu("Share") { Item(…) … }.icon(.share)`: a row of a menu that opens its own rows (the system's nested menu).
public struct Submenu<Rows: View>: View {
  let title: String
  let rows: Rows
  private var glyph: Glyph?
  private var isDisabled = false
  private var identifier: String?

  public init(_ title: String, @ViewBuilder rows: () -> Rows) {
    self.title = title
    self.rows = rows()
  }

  public var body: some View {
    SwiftUI.Menu {
      rows
    } label: {
      BloomMenuRowLabel(title: title, glyph: glyph)
    }
    .disabled(isDisabled)
    .accessibilityIdentifier(identifier ?? "")
  }

  public func icon(_ value: Glyph) -> Self { var s = self; s.glyph = value; return s }
  /// `.iconSize(…)`, `.iconForeground(…)`: the system menu draws its rows' glyphs at its own size and ink.
  public func iconSize(_ value: Tokens.IconSize) -> Self { self }
  public func iconForeground(_ value: BloomColor) -> Self { self }
  public func bloomDisabled(_ value: Bool = true) -> Self { var s = self; s.isDisabled = value; return s }
  public func bloomTestID(_ id: String) -> Self { var s = self; s.identifier = id; return s }
  public func id(_ id: String) -> Self { var s = self; s.identifier = id; return s }
}

/// `ContextMenu(view, Item(…), Submenu(…) { … }, …)` or `ContextMenu(view) { rows }`: a long press on `view` opens the rows (the
/// system's context menu, growing out of the view). A press that is not held is the view's own.
public struct ContextMenu<Trigger: View>: View {
  let trigger: Trigger
  private let rows: [AnyView]
  private var isDisabled = false

  public init<each Row: View>(_ trigger: Trigger, _ rows: repeat each Row) {
    self.trigger = trigger
    var list: [AnyView] = []
    repeat list.append(AnyView(each rows))
    self.rows = list
  }

  public init<Rows: View>(_ trigger: Trigger, @ViewBuilder rows: () -> Rows) {
    self.trigger = trigger
    self.rows = [AnyView(rows())]
  }

  public var body: some View {
    if isDisabled || rows.isEmpty {
      trigger
    } else {
      trigger.contextMenu {
        ForEach(rows.indices, id: \.self) { rows[$0] }
      }
    }
  }

  public func bloomDisabled(_ value: Bool = true) -> Self { var c = self; c.isDisabled = value; return c }
}
#endif
