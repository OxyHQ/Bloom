// A .bloom Header configures the system navigation bar of its destination. UIKit keeps
// ownership of scroll-edge masking, back gestures, grouping and the toolbar's hit targets.
#if canImport(SwiftUI)
import SwiftUI

public struct Header {
  let title: String
  private(set) var presentationStyle = Tokens.HeaderPresentation.floating
  private(set) var edge = Tokens.ScrollEdge.auto
  private(set) var titleDisplay = Tokens.TitleDisplay.inline
  private(set) var leading: [AnyView] = []
  private(set) var trailing: [AnyView] = []
  private(set) var searchField: Search?

  public init(_ title: String = "") { self.title = title }

  public func presentation(_ style: Tokens.HeaderPresentation) -> Self {
    var copy = self; copy.presentationStyle = style; return copy
  }

  public func bloomTitleDisplay(_ display: Tokens.TitleDisplay) -> Self {
    var copy = self; copy.titleDisplay = display; return copy
  }

  public func bloomScrollEdge(_ edge: Tokens.ScrollEdge) -> Self {
    var copy = self; copy.edge = edge; return copy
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

private struct NavigationHeader: ViewModifier {
  let header: Header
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
    let field = header.searchField
    let editing = field.map { !$0.canCollapse || searchOpen } ?? false
    let titled = content.navigationTitle(editing ? "" : header.title).toolbar {
      if editing, let field {
        ToolbarItem(placement: .principal) {
          BoundSearchField(field: field, focusOnOpen: field.canCollapse,
            dismiss: field.canCollapse ? { searchOpen = false } : nil)
        }
      }
      if !editing, !header.leading.isEmpty {
        ToolbarItemGroup(placement: leading) {
          ForEach(header.leading.indices, id: \.self) { header.leading[$0] }
        }
      }
      if !editing, !header.trailing.isEmpty {
        ToolbarItemGroup(placement: trailing) {
          ForEach(header.trailing.indices, id: \.self) { header.trailing[$0] }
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
    styled(titled.navigationBarTitleDisplayMode(header.titleDisplay == .large ? .large : .inline))
    #endif
  }

  @ViewBuilder private func styled(_ content: some View) -> some View {
    if header.presentationStyle == .bar {
      #if os(macOS)
      content.toolbarBackground(palette.color(.background), for: .windowToolbar)
        .toolbarBackground(.visible, for: .windowToolbar)
      #else
      content.toolbarBackground(palette.color(.background), for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
      #endif
    } else if header.presentationStyle == .floating {
      content.modifier(FloatingHeaderEdge(edge: header.edge))
    } else {
      content
    }
  }
}

struct FloatingHeaderEdge: ViewModifier {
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
  public func bloomHeader(_ header: Header) -> some View {
    modifier(NavigationHeader(header: header))
  }
}
#endif
