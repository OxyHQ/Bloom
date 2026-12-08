// A .bloom Top toolbar configures the system navigation bar of its destination. UIKit keeps
// ownership of scroll-edge masking, back gestures, grouping and the toolbar's hit targets.
#if canImport(SwiftUI)
import SwiftUI

public struct TopToolbar {
  let title: String
  private(set) var presentationStyle = Tokens.TopToolbarPresentation.floating
  private(set) var edge = Tokens.ScrollEdge.auto
  private(set) var titleDisplay = Tokens.TitleDisplay.inline
  private(set) var leading: [AnyView] = []
  private(set) var trailing: [AnyView] = []
  private(set) var searchField: Search?
  /// `.frame(maxWidth:)`: the column's width. The system navigation bar owns its width, so it is kept and not applied.
  private(set) var maxWidth: Double?

  public init(_ title: String = "") { self.title = title }

  public func presentation(_ style: Tokens.TopToolbarPresentation) -> Self {
    var copy = self; copy.presentationStyle = style; return copy
  }

  public func bloomTitleDisplay(_ display: Tokens.TitleDisplay) -> Self {
    var copy = self; copy.titleDisplay = display; return copy
  }

  public func bloomScrollEdge(_ edge: Tokens.ScrollEdge) -> Self {
    var copy = self; copy.edge = edge; return copy
  }

  public func bloomFrame(minWidth: Double? = nil, maxWidth: Double? = nil, minHeight: Double? = nil, maxHeight: Double? = nil) -> Self {
    var copy = self; copy.maxWidth = maxWidth; return copy
  }

  public func search(_ field: Search) -> Self {
    var copy = self; copy.searchField = field; return copy
  }

  @MainActor public func bloomToolbarLeading<each Item: View>(_ items: repeat each Item) -> Self {
    var copy = self
    repeat copy.leading.append(AnyView(each items))
    return copy
  }

  @MainActor public func bloomToolbar<each Item: View>(_ items: repeat each Item) -> Self {
    var copy = self
    repeat copy.trailing.append(AnyView(each items))
    return copy
  }
}

private struct NavigationTopToolbar: ViewModifier {
  let topToolbar: TopToolbar
  @State private var searchOpen = false
  @Environment(\.bloomPalette) private var palette

  private var leading: ToolbarItemPlacement {
    #if os(macOS)
    return .navigation
    #else
    return .navigationBarLeading
    #endif
  }

  private var trailing: ToolbarItemPlacement {
    #if os(macOS)
    return .primaryAction
    #else
    return .navigationBarTrailing
    #endif
  }

  @ViewBuilder func body(content: Content) -> some View {
    let field = topToolbar.searchField
    let editing = field.map { !$0.canCollapse || searchOpen } ?? false
    let titled = content.navigationTitle(editing ? "" : topToolbar.title).toolbar {
      if editing, let field {
        ToolbarItem(placement: .principal) {
          BoundSearchField(field: field, focusOnOpen: field.canCollapse,
            dismiss: field.canCollapse ? { searchOpen = false } : nil)
        }
      }
      if !editing, !topToolbar.leading.isEmpty {
        ToolbarItemGroup(placement: leading) {
          ForEach(topToolbar.leading.indices, id: \.self) { topToolbar.leading[$0] }
        }
      }
      if !editing, !topToolbar.trailing.isEmpty {
        ToolbarItemGroup(placement: trailing) {
          ForEach(topToolbar.trailing.indices, id: \.self) { topToolbar.trailing[$0] }
        }
      }
      if !editing, let field {
        ToolbarItem(placement: trailing) {
          SearchTrigger(field: field) { searchOpen = true }
        }
      }
    }
    #if os(macOS)
    styled(titled)
    #else
    styled(titled.navigationBarTitleDisplayMode(topToolbar.titleDisplay == .large ? .large : .inline))
    #endif
  }

  @ViewBuilder private func styled(_ content: some View) -> some View {
    if topToolbar.presentationStyle == .bar {
      #if os(macOS)
      content.toolbarBackground(palette.color(.background), for: .windowToolbar)
        .toolbarBackground(.visible, for: .windowToolbar)
      #else
      content.toolbarBackground(palette.color(.background), for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
      #endif
    } else if topToolbar.presentationStyle == .floating {
      content.modifier(FloatingTopToolbarEdge(edge: topToolbar.edge))
    } else {
      content
    }
  }
}

struct FloatingTopToolbarEdge: ViewModifier {
  let edge: Tokens.ScrollEdge

  @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

  @ViewBuilder func body(content: Content) -> some View {
    if #available(iOS 26.0, macOS 26.0, *) {
      // The navigation bar already owns the scroll-edge material. Installing a
      // separate backdrop here would compound its blur and its compositing cost.
      content
        .scrollEdgeEffectStyle(.soft, for: .top)
        .scrollEdgeEffectHidden(edge == .none || reduceTransparency, for: .top)
    } else {
      content
    }
  }
}

extension View {
  public func bloomTopToolbar(_ topToolbar: TopToolbar) -> some View {
    modifier(NavigationTopToolbar(topToolbar: topToolbar))
  }
}
#endif
