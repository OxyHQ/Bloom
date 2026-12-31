// A compact chat reveals its navigation beneath the existing conversation. Both positions
// share the same content subtree so native editor focus, selection and scroll survive.
#if canImport(SwiftUI)
import SwiftUI

struct ChatSidebarGeometry: Equatable {
  let persistent: Bool
  let column: CGFloat
  let travel: CGFloat

  init(width: CGFloat, desktop: Bool, expanded: Double, collapsed: Double, isCollapsed: Bool) {
    persistent = desktop && width >= 1024
    let requested = persistent && isCollapsed ? collapsed : expanded
    column = max(0, min(CGFloat(requested), width - 44))
    travel = persistent ? column : min(max(0, width - 44), column + 12)
  }
}

public struct AiChatShell<Content: View>: View {
  private let content: Content
  private let sidebar: (() -> AnyView)?
  private let mobileSidebar: (() -> AnyView)?
  private let sidebarWidth: Double
  private let collapsed: Bool
  private let collapsedWidth: Double
  private let closeLabel: String?
  private let drawerOnly: Bool
  private var externalOpen: Binding<Bool>?
  private var paintsContent = true
  @State private var localOpen = false
  @GestureState private var translation: CGFloat?
  @Environment(\.bloomInsideNavigation) private var insideNavigation
  @Environment(\.bloomPalette) private var palette
  @Environment(\.layoutDirection) private var direction
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ content: Content, sidebar: (() -> AnyView)? = nil,
              mobileSidebar: (() -> AnyView)? = nil, sidebarWidth: Double = 260,
              sidebarCollapsed: Bool = false, collapsedSidebarWidth: Double = 80,
              closeLabel: String? = nil, rail: (() -> AnyView)? = nil, railWidth: Double? = nil,
              pageMaxWidth: Double? = nil, paneGap: Double? = nil, plain: Bool = false,
              drawerOnly: Bool = false) {
    // A rail, its width, the page's widest and the gap between panes are a wide window's (768 and up, a docked sidebar beside the
    // page): a phone draws the drawer, so they change nothing here yet. `plain` (a flat shell's page in the window's own colour) is
    // what this page always is: the theme's background.
    _ = (rail, railWidth, pageMaxWidth, paneGap, plain)
    self.content = content
    self.sidebar = sidebar
    self.mobileSidebar = mobileSidebar
    self.sidebarWidth = sidebarWidth
    self.collapsed = sidebarCollapsed
    self.collapsedWidth = collapsedSidebarWidth
    self.closeLabel = closeLabel
    self.drawerOnly = drawerOnly
  }

  public func navOpen(_ open: Binding<Bool>) -> Self {
    var copy = self
    copy.externalOpen = open
    return copy
  }

  public func surface(_ draws: Bool = true) -> Self {
    var copy = self
    copy.paintsContent = draws
    return copy
  }

  @ViewBuilder private var conversation: some View {
    #if os(iOS)
    if insideNavigation || content is any BloomNavigationRoot {
      content
    } else {
      SwiftUI.NavigationStack { content.environment(\.bloomInsideNavigation, true) }
    }
    #else
    content
    #endif
  }

  private func drag(width: CGFloat, travel: CGFloat, open: Binding<Bool>) -> some Gesture {
    let rtl = direction == .rightToLeft
    return DragGesture(minimumDistance: 10)
      .updating($translation) { value, progress, _ in
        let delta = value.translation.width * (rtl ? -1 : 1)
        let fromEdge = rtl ? width - value.startLocation.x : value.startLocation.x
        guard abs(delta) > abs(value.translation.height),
              open.wrappedValue || (fromEdge <= 32 && delta > 0) else { return }
        progress = min(travel, max(0, (open.wrappedValue ? travel : 0) + delta))
      }
      .onEnded { value in
        let delta = value.translation.width * (rtl ? -1 : 1)
        let fromEdge = rtl ? width - value.startLocation.x : value.startLocation.x
        guard abs(delta) > abs(value.translation.height),
              open.wrappedValue || (fromEdge <= 32 && delta > 0) else { return }
        let projected = value.predictedEndTranslation.width * (rtl ? -1 : 1)
        open.wrappedValue = (open.wrappedValue ? travel : 0) + projected > travel / 2
      }
  }

  public var body: some View {
    let open = externalOpen ?? $localOpen
    GeometryReader { area in
      let size = ChatSidebarGeometry(width: area.size.width, desktop: sidebar != nil && !drawerOnly,
                                     expanded: sidebarWidth, collapsed: collapsedWidth, isCollapsed: collapsed)
      let hasSidebar = sidebar != nil || mobileSidebar != nil
      let shown = hasSidebar && open.wrappedValue && !size.persistent
      let offset = size.persistent ? size.column : translation ?? (shown ? size.travel : 0)
      SwiftUI.ZStack(alignment: .leading) {
        if size.persistent || shown || translation != nil {
          // The drawer's room is the shell's, never the sidebar's (the kit's reveal host, AppShellEngine.tsx): 12 above and below it and 6 across, so it sits
          // in the column plus 12 the page slides by. Docked, the column is the sidebar's own.
          (size.persistent ? sidebar : mobileSidebar ?? sidebar)?()
            .frame(width: size.column)
            .padding(.horizontal, size.persistent ? 0 : 6)
            .padding(.vertical, size.persistent ? 0 : 12)
            .frame(maxHeight: .infinity)
            .accessibilityAddTraits(shown ? .isModal : [])
            .accessibilityAction(.escape) { open.wrappedValue = false }
        }
        conversation
          .frame(width: max(0, area.size.width - (size.persistent ? size.column : 0)), height: area.size.height)
          .background(paintsContent ? palette.color(.background) : .clear)
          .accessibilityHidden(shown)
          .overlay {
            if shown {
              SwiftUI.Button { open.wrappedValue = false } label: {
                (palette.scheme == .dark ? SwiftUI.Color.white.opacity(0.05) : SwiftUI.Color.black.opacity(0.1))
                  .contentShape(Rectangle())
              }
              .buttonStyle(.plain)
              .accessibilityLabel(closeLabel.map { SwiftUI.Text(verbatim: $0) } ?? SwiftUI.Text("Close navigation"))
              .accessibilityAction(.escape) { open.wrappedValue = false }
              .keyboardShortcut(.cancelAction)
            }
          }
          .offset(x: direction == .rightToLeft ? -offset : offset)
      }
      .frame(width: area.size.width, height: area.size.height, alignment: .leading)
      .clipped()
      .simultaneousGesture(drag(width: area.size.width, travel: size.travel, open: open), including: !size.persistent && hasSidebar ? .all : .subviews)
      .animation(reduceMotion ? nil : .timingCurve(0.2, 0.7, 0.3, 1, duration: 0.25), value: shown)
    }
  }
}
#endif
