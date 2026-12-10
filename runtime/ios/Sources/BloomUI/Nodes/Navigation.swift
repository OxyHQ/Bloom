// `NavigationStack(root:tabs:sheets:) { route in … }`: the app's navigation over its typed
// `Routable` enum (stdlib/Bloom/Navigation.bloom). On iOS a stack is SwiftUI's
// `NavigationStack(path:)` (the system's top toolbar, Liquid Glass on iOS 26) with Bloom's scrim
// under it; the tab bar is Bloom's (Material/TabBar.swift: scrubbable, a haptic per tab, on the
// one material, over the progressive blur band), or the system's `TabView` with
// `.bloomTabBarStyle(.system)` (for the side-by-side recordings); `push`, `replace` and
// `dismiss` drive the stack in front, as the router does today.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// The navigation state of the app: each tab's stack, the selected tab, the sheet in front.
@MainActor
public final class BloomRouter: ObservableObject {
  /// The router of the app's `NavigationStack` (the one `push(_:)` drives).
  public static var current: BloomRouter? = nil

  @Published var paths: [Int: [AnyHashable]] = [:]
  @Published var selected = 0
  @Published var sheet: AnyHashable? = nil
  var sheetRoutes: Set<AnyHashable> = []

  public init() {}

  func push(_ route: AnyHashable) {
    if sheetRoutes.contains(route) {
      sheet = route
    } else {
      paths[selected, default: []].append(route)
    }
  }

  func replace(_ route: AnyHashable) {
    var path = paths[selected, default: []]
    if !path.isEmpty { path.removeLast() }
    path.append(route)
    paths[selected] = path
  }

  func back() {
    if sheet != nil {
      sheet = nil
    } else if var path = paths[selected], !path.isEmpty {
      path.removeLast()
      paths[selected] = path
    }
  }
}

/// Goes to `route`: pushed, or presented when it is one of the stack's `sheets:`. `transition` is accepted and iOS plays its own push for every
/// one: a `.sweep` is drawn on the web alone (`runtime/web/src/sweep.ts`, docs/sweep-transition.md).
/// Callable from any of the program's code (an `@Observable` model's method too): Bloom code runs on the main actor, which this asserts.
public func push<R: Hashable>(_ route: R, transition: NavigationTransition = .automatic) {
  nonisolated(unsafe) let target = AnyHashable(route)
  MainActor.assumeIsolated { BloomRouter.current?.push(target) }
}

/// Goes to `route` in place of the screen in front, with `transition` as `push` takes it.
public func replace<R: Hashable>(_ route: R, transition: NavigationTransition = .automatic) {
  nonisolated(unsafe) let target = AnyHashable(route)
  MainActor.assumeIsolated { BloomRouter.current?.replace(target) }
}

/// `NavigationLink(Route.home) { Text("…") }`: its content, which pushes `route` when pressed (Android's
/// `NavigationLink`: a button with no paint of its own, dimmed while held).
public struct NavigationLink<R: Hashable, Label: View>: View {
  let route: R
  let label: Label

  public init(_ route: R, @ViewBuilder label: () -> Label) {
    self.route = route
    self.label = label()
  }

  public var body: some View {
    SwiftUI.Button(action: { push(route) }) { label }
      .buttonStyle(.plain)
      .accessibilityAddTraits(.isLink)
  }
}

/// How a navigation's screen change is drawn (`NavigationTransition.kind`): Bloom's own, or a sweep.
public enum NavigationTransitionKind: Sendable, Equatable { case automatic, sweep }

/// Where a sweep comes from: a side of the screen (`leading`/`trailing` follow the writing), or a ring out of the pressed control.
public enum SweepEdge: Sendable, Equatable { case top, bottom, leading, trailing, center }

/// How the screen changes on one navigation (`push(route, transition:)`); the standard library's `NavigationTransition`.
public struct NavigationTransition: Sendable, Equatable {
  public let kind: NavigationTransitionKind
  public let from: SweepEdge

  public init(kind: NavigationTransitionKind, from: SweepEdge) {
    self.kind = kind
    self.from = from
  }

  /// Bloom's own change of screen.
  public static var automatic: NavigationTransition { NavigationTransition(kind: .automatic, from: .top) }
  /// The screen turns behind a band of colour from `from`.
  public static func sweep(from: SweepEdge = .top) -> NavigationTransition { NavigationTransition(kind: .sweep, from: from) }
}

/// Back to the screen under this one (or closes the sheet in front).
public func dismiss() { MainActor.assumeIsolated { BloomRouter.current?.back() } }

/// Whose tab bar the navigation draws.
public enum BloomTabBarStyle: Sendable { case bloom, system }

struct TabBarStyleKey: EnvironmentKey {
  static let defaultValue = BloomTabBarStyle.bloom
}

extension EnvironmentValues {
  public var bloomTabBarStyle: BloomTabBarStyle {
    get { self[TabBarStyleKey.self] }
    set { self[TabBarStyleKey.self] = newValue }
  }
}

extension View {
  /// Bloom's own tab bar (the default) or the system's.
  public func bloomTabBarStyle(_ style: BloomTabBarStyle) -> some View { environment(\.bloomTabBarStyle, style) }
}

private struct InsideNavigationKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
  var bloomInsideNavigation: Bool {
    get { self[InsideNavigationKey.self] }
    set { self[InsideNavigationKey.self] = newValue }
  }
}
protocol BloomNavigationRoot {}

public struct NavigationStack<R: Hashable, Destination: View>: View, BloomNavigationRoot {
  let root: R
  let tabs: [Bloom.Tab<R>]
  let sheets: [R]
  let destination: (R) -> Destination
  @StateObject private var router = BloomRouter()
  @Environment(\.bloomTabBarStyle) private var tabBarStyle
  /// The `NavigationPanel` the stack is drawn in (NavigationPanel.swift), none for the page's own stack.
  @Environment(\.bloomPanelHost) private var panelHost

  public init(root: R, tabs: [Bloom.Tab<R>] = [], sheets: [R] = [], @ViewBuilder destination: @escaping (R) -> Destination) {
    self.root = root
    self.tabs = tabs
    self.sheets = sheets
    self.destination = destination
  }

  public var body: some View {
    Group {
      if tabs.isEmpty {
        stack(0, root)
      } else if tabBarStyle == .bloom {
        SwiftUI.ZStack {
          ForEach(Array(tabs.enumerated()), id: \.offset) { index, tab in
            let front = router.selected == index
            stack(index, tab.route)
              // The bar claims the bottom edge at its expanded height (the content scrolls
              // under it, and ends above it).
              .safeAreaInset(edge: .bottom, spacing: 0) {
                SwiftUI.Color.clear.frame(height: CGFloat(BloomTabBarMetrics.height))
              }
              .opacity(front ? 1 : 0)
              .allowsHitTesting(front)
              .accessibilityHidden(!front)
              // Only the tab in front drives the chrome.
              .transformPreference(BloomScrollOffsetKey.self) { if !front { $0 = 0 } }
          }
        }
        .overlayPreferenceValue(BloomScrollOffsetKey.self, alignment: .bottom) { y in
          TabBarHost(
            items: tabs.map { BloomTabItem($0.title, glyph: TabGlyph.named($0.icon, selected: false), selected: TabGlyph.named($0.icon, selected: true)) },
            selection: $router.selected,
            scrollY: y)
        }
      } else {
        TabView(selection: $router.selected) {
          ForEach(Array(tabs.enumerated()), id: \.offset) { index, tab in
            stack(index, tab.route)
              .tabItem {
                Icon(TabGlyph.named(tab.icon, selected: router.selected == index))
                SwiftUI.Text(verbatim: tab.title)
              }
              .tag(index)
          }
        }
      }
    }
    .environment(\.bloomInsideNavigation, true)
    .onAppear {
      router.sheetRoutes = Set(sheets.map { AnyHashable($0) })
      // In a panel, the stack is the one a bare `push` drives only while its panel is the active one.
      panelHost?.router = router
      if panelHost?.isActive ?? true { BloomRouter.current = router }
    }
  }

  private func stack(_ index: Int, _ start: R) -> some View {
    let path = Binding<[AnyHashable]>(
      get: { router.paths[index] ?? [] },
      set: { router.paths[index] = $0 })
    return SwiftUI.NavigationStack(path: path) {
      destination(start)
        .navigationDestination(for: AnyHashable.self) { route in
          if let r = route.base as? R { destination(r) }
        }
    }
  }
}

/// The tab bar over the stacks: the progressive blur band under it, the bar 16 above the bottom
/// (or the home indicator's inset), minimized as the screen in front scrolls.
struct TabBarHost: View {
  let items: [BloomTabItem]
  @Binding var selection: Int
  let scrollY: Double
  @State private var minimizer = BloomTabBarMinimizer()
  @State private var minimized = 0.0
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    GeometryReader { proxy in
      let inset = Double(proxy.safeAreaInsets.bottom)
      let bottom = max(inset, 16)
      SwiftUI.ZStack(alignment: .bottom) {
        BloomProgressiveBlur(edge: .bottom, height: bottom + BloomTabBarMetrics.height + BloomTabBarMetrics.blurBleed)
        // `bottom` from the screen's edge; the band under it reaches the edge (padding the whole stack by the inset
        // after `ignoresSafeArea` lifted the band too, and left the home indicator's strip unpainted and sharp).
        BloomTabBar(items, selection: $selection, minimized: minimized)
          .padding(.bottom, CGFloat(bottom))
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
      .ignoresSafeArea(edges: .bottom)
    }
    .onChange(of: scrollY) { y in
      guard let target = minimizer.target(scrolledTo: y), target != minimized else { return }
      if reduceMotion {
        minimized = target
      } else {
        withAnimation(BloomMotion.expand) { minimized = target }
      }
    }
    .onChange(of: selection) { _ in withAnimation(BloomMotion.expand) { minimized = 0 } }
  }
}

/// A bar placed by a screen, using the same descriptors, selection and scrub as its tab navigator.
public struct BottomBar: View {
  let tabs: [Bloom.Tab<String>]
  private var binding: Binding<String>?
  private var accessory: AnyView?
  private var appearance: Tokens.BottomBarStyle = .glass

  public init(_ tabs: Bloom.Tab<String>...) { self.tabs = tabs }
  public func selection(_ value: Binding<String>) -> Self { var copy = self; copy.binding = value; return copy }
  public func style(_ value: Tokens.BottomBarStyle) -> Self { var copy = self; copy.appearance = value; return copy }
  public func action<Accessory: View>(_ view: Accessory) -> Self {
    var copy = self; copy.accessory = AnyView(view); return copy
  }
  @ViewBuilder private var rail: some View {
    if !tabs.isEmpty {
      BloomTabBar(tabs.map { BloomTabItem($0.title, glyph: TabGlyph.named($0.icon, selected: false), selected: TabGlyph.named($0.icon, selected: true)) },
        selection: Binding(get: { tabs.firstIndex { $0.route == binding?.wrappedValue } ?? -1 },
                           set: { index in if tabs.indices.contains(index) { binding?.wrappedValue = tabs[index].route } }), appearance: appearance)
    }
  }
  @ViewBuilder public var body: some View {
    if let accessory {
      SwiftUI.HStack(spacing: 8) { rail; accessory.fixedSize() }
    } else {
      rail
    }
  }
}

/// A tab's glyph by its Bloom icon name (`"home"`), filled when selected.
enum TabGlyph {
  static func named(_ name: String, selected: Bool) -> Glyph {
    switch (name, selected) {
    case ("sparkling", false): .sparkling
    case ("sparkling", true): .sparklingFill
    case ("robot2", false): .robot2
    case ("robot2", true): .robot2Fill
    case ("notification3", false): .notification3
    case ("notification3", true): .notification3Fill
    case ("home", false): .home
    case ("home", true): .homeFill
    case ("settings", false): .settings3
    case ("settings", true): .settings3Fill
    case ("search", false): .search
    case ("search", true): .searchFill
    case ("notification", false), ("notifications", false): .notification
    case ("notification", true), ("notifications", true): .notificationFill
    case ("user", false), ("profile", false): .user
    case ("user", true), ("profile", true): .userFill
    default: .home
    }
  }
}
#endif
