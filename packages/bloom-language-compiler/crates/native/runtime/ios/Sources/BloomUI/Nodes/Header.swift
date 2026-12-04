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
    let titled = content.navigationTitle(header.title).toolbar {
      if !header.leading.isEmpty {
        ToolbarItemGroup(placement: leading) {
          ForEach(header.leading.indices, id: \.self) { header.leading[$0] }
        }
      }
      if !header.trailing.isEmpty {
        ToolbarItemGroup(placement: trailing) {
          ForEach(header.trailing.indices, id: \.self) { header.trailing[$0] }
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

  @ViewBuilder func body(content: Content) -> some View {
    if #available(iOS 26.0, macOS 26.0, *) {
      switch edge {
      case .auto: content.scrollEdgeEffectStyle(.soft, for: .top)
      case .none: content.scrollEdgeEffectHidden(true, for: .top)
      case .always: content.scrollEdgeEffectHidden(true, for: .top)
          .overlay(alignment: .top) { BloomHeaderScrim(progress: 1) }
      }
    } else {
      switch edge {
      case .auto: content.bloomHeaderScrim()
      case .always: content.overlay(alignment: .top) { BloomHeaderScrim(progress: 1) }
      case .none: content
      }
    }
  }
}

extension View {
  public func bloomHeader(_ header: Header) -> some View {
    modifier(NavigationHeader(header: header))
  }
}
#endif
