// `NavigationStack(root:tabs:sheets:) { route in … }`: the app's navigation over its typed
// `Routable` enum (stdlib/Bloom/Navigation.bloom). On iOS a stack is SwiftUI's
// `NavigationStack(path:)` (the system's top toolbar, Liquid Glass on iOS 26) with Bloom's scrim
// under it; the bottom toolbar is Bloom's one island (BottomToolbarModes.swift: the tabs scrubbable with a haptic per tab, or the
// screen's search field or reply composer, morphing between them on the one glass, over the progressive blur band), or the system's
// `TabView` with `.bloomTabBarStyle(.system)` (for the side-by-side recordings); `push`, `replace` and `dismiss` drive the stack in
// front, as the router does today.
#if canImport(SwiftUI)
import Foundation
import SwiftUI
import Bloom

// Keep this environment value available to shared views. SwiftUI owns its control sizes.
private struct AdaptiveControlsKey: EnvironmentKey { static let defaultValue = false }
private struct AdaptiveGalleriesKey: EnvironmentKey { static let defaultValue = false }

extension EnvironmentValues {
  public var adaptiveControls: Bool {
    get { self[AdaptiveControlsKey.self] }
    set { self[AdaptiveControlsKey.self] = newValue }
  }

  public var adaptiveGalleries: Bool {
    get { self[AdaptiveGalleriesKey.self] }
    set { self[AdaptiveGalleriesKey.self] = newValue }
  }
}

/// The navigation state of the app: each tab's stack, the selected tab, the sheet in front.
@MainActor
public final class BloomRouter: ObservableObject {
  /// The router of the app's `NavigationStack` (the one `push(_:)` drives).
  public static var current: BloomRouter? = nil

  /// Each tab's pushed screens. Whatever writes them (a push, `dismiss()`, the system's back swipe through the stack's path
  /// binding) answers the presentations whose screen it took away (`BloomPresentations.settle`).
  @Published var paths: [Int: [AnyHashable]] = [:] { didSet { BloomPresentations.settle(self) } }
  @Published var selected = 0
  /// The sheet in front; its drag down writes nil, as `dismiss()` does.
  @Published var sheet: AnyHashable? = nil { didSet { BloomPresentations.settle(self) } }
  var sheetRoutes: Set<AnyHashable> = []

  public init() {}

  func push(_ route: AnyHashable) {
    if sheetRoutes.contains(route) {
      sheet = route
    } else if let tab = tabRoutes.firstIndex(of: route) {
      // A tab's route: that tab chosen, its own stack kept as it was left (each tab keeps its pushed screens).
      selected = tab
    } else if tabRoutes.isEmpty && route == rootRoute {
      // The root pushed again: the root as it was, the screens over it gone.
      paths[selected] = []
    } else if destinations.contains(route), let held = paths[selected, default: []].lastIndex(of: route) {
      // A place of the app held under the screen in front (`destinations:`): it comes back as it was, the screens over it gone.
      paths[selected] = Array(paths[selected, default: []].prefix(held + 1))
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

  /// Back, as Android's Back and the web's history back: the sheet closed, else the screen in front away, else the first tab.
  func back() {
    if sheet != nil {
      sheet = nil
    } else if var path = paths[selected], !path.isEmpty {
      path.removeLast()
      paths[selected] = path
    } else if !tabRoutes.isEmpty && selected != 0 {
      selected = 0
    }
  }

  /// Whether Back has somewhere to go (`canDismiss()`): the sheet, a screen pushed, or a tab other than the first.
  var canGoBack: Bool {
    sheet != nil || !(paths[selected] ?? []).isEmpty || (!tabRoutes.isEmpty && selected != 0)
  }

  /// The route an address names in the stack's `Routable` enum (`routeOfAddress`), set by its `NavigationStack`.
  var routeOfHref: ((String) -> AnyHashable?)?
  /// The stack's root and its tabs' routes: an address of one shows it with nothing over it.
  var rootRoute: AnyHashable?
  var tabRoutes: [AnyHashable] = []
  /// The app's other places (`NavigationStack(destinations:)`): pushed again while held in the stack, one comes back as it was.
  var destinations: [AnyHashable] = []

  /// `push(href:)` / `replace(href:)`: the route `href` names, pushed over the screen in front (or in its place); the root or a tab is
  /// selected with nothing over it (the root is the first tab). False when no route has that address.
  @discardableResult
  func open(href: String, replacing: Bool) -> Bool {
    guard let route = routeOfHref?(href) else { return false }
    let tab = tabRoutes.firstIndex(of: route) ?? (route == rootRoute && !tabRoutes.isEmpty ? 0 : nil)
    if let tab {
      sheet = nil
      selected = tab
      paths[tab] = []
    } else if route == rootRoute {
      sheet = nil
      paths[selected] = []
    } else if replacing {
      replace(route)
    } else {
      push(route)
    }
    return true
  }
}

/// A `Routable` enum's addresses as its `@route` patterns write them (`"conversation": "/c/:id"`, `"gemie": "/@:handle"`,
/// `"notFound": "/*path"`), by case name; a case left out is its name in kebab-case then its values (`/trend-graph`, `/post/:id`). The
/// backend writes it beside `routeTable` (`bloom_lang::route`).
public protocol RoutableAddresses: Routable {
  static var routePatterns: OrderedDictionary<String, String> { get }
}

/// One segment of a route pattern: a literal prefix (all of it without a parameter), the parameter after it, or `*name`'s rest.
struct RoutePatternSegment: Equatable {
  var prefix: String
  var param: String?
  var rest = false
}

/// Parses `/@:handle/details` (`bloom_lang::route::parse`); `nil` for a malformed pattern. The query after a `?` (`?screen=:startsAt`) is
/// `routeQueryNames`'.
func parseRoutePattern(_ text: String) -> [RoutePatternSegment]? {
  let path = text.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? text
  guard path.hasPrefix("/"), path.count > 1 else { return nil }
  var segments: [RoutePatternSegment] = []
  for part in path.dropFirst().split(separator: "/", omittingEmptySubsequences: false) {
    let raw = String(part)
    if raw.isEmpty { return nil }
    if raw.hasPrefix("*") {
      segments.append(RoutePatternSegment(prefix: "", param: String(raw.dropFirst()), rest: true))
    } else if raw.contains(":") {
      let halves = part.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false)
      segments.append(RoutePatternSegment(prefix: String(halves[0]), param: String(halves[1])))
    } else {
      segments.append(RoutePatternSegment(prefix: raw, param: nil))
    }
  }
  return segments
}

/// The names a pattern's query gives its values (`/login?screen=:startsAt&redirect-uri=:redirect` is `startsAt` read from `screen` and
/// `redirect` from `redirect-uri`, a screen's `@query("screen")`), by label. A value it does not name is read under its label.
func routeQueryNames(_ text: String) -> [String: String] {
  let halves = text.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
  guard halves.count == 2 else { return [:] }
  var names: [String: String] = [:]
  for pair in halves[1].split(separator: "&") {
    let parts = pair.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
    guard parts.count == 2, parts[1].hasPrefix(":"), parts[1].count > 1 else { continue }
    names[String(parts[1].dropFirst())] = String(parts[0])
  }
  return names
}

/// A case's name in kebab-case, its default path segment (`trendGraph` is `trend-graph`).
func routeSegmentName(_ name: String) -> String {
  var out = ""
  for c in name {
    if c.isUppercase {
      if !out.isEmpty { out.append("-") }
      out.append(contentsOf: c.lowercased())
    } else {
      out.append(c)
    }
  }
  return out
}

/// The parameters `segments` give the pattern (`["c", "42"]` over `/c/:id` is `["id": "42"]`), or `nil` when it does not match. The
/// trailing whole-segment parameters may be left off, the last first (the case's reader then refuses a required one); a catch-all takes the
/// rest of the path, one segment or more, joined by `/`.
func matchRoutePattern(_ pattern: [RoutePatternSegment], _ segments: [String]) -> OrderedDictionary<String, String>? {
  let catchAll = pattern.last?.rest ?? false
  let tail = pattern.reversed().prefix { !$0.rest && $0.prefix.isEmpty && $0.param != nil }.count
  if catchAll {
    guard segments.count >= pattern.count else { return nil }
  } else {
    guard segments.count <= pattern.count, segments.count >= pattern.count - tail else { return nil }
  }
  var params = OrderedDictionary<String, String>()
  for (i, part) in pattern.enumerated() where i < segments.count {
    let segment = segments[i]
    guard let param = part.param else {
      if segment != part.prefix { return nil }
      continue
    }
    if part.rest {
      params[param] = segments[i...].joined(separator: "/")
      break
    }
    guard segment.hasPrefix(part.prefix), segment.count > part.prefix.count else { return nil }
    params[param] = String(segment.dropFirst(part.prefix.count))
  }
  return params
}

/// The route an address names (`/c/42`, `/@pepe?tab=x`, a deep link's `gemies://c/42`, a web URL): the root for `/`; each case tried by
/// how fixed its first segment is (a literal, then a prefix and a parameter, then a bare parameter; a catch-all last), fewer parameters
/// first, then as declared (`bloom_lang::route`), a label the path does not name read from the query; then the path as `routePath` writes
/// it (`/conversation/42`, what `href(route)` gives). `nil` when no case has that address. Group segments (`(tabs)`) are skipped.
public func routeOfAddress<R: Routable>(_ href: String, as type: R.Type = R.self) -> R? {
  var address = Substring(href)
  if let hash = address.firstIndex(of: "#") { address = address[..<hash] }
  var queryText: Substring = ""
  if let mark = address.firstIndex(of: "?") {
    queryText = address[address.index(after: mark)...]
    address = address[..<mark]
  }
  // A deep link's or a web URL's path: a custom scheme's "host" is the first segment, a web URL's host is not.
  if let scheme = address.range(of: "://"), isExternalAddress(String(address[..<scheme.upperBound])) {
    let name = address[..<scheme.lowerBound].lowercased()
    address = address[scheme.upperBound...]
    if name == "http" || name == "https" { address = address[(address.firstIndex(of: "/") ?? address.endIndex)...] }
  }
  let segments = address.split(separator: "/")
    .filter { !($0.hasPrefix("(") && $0.hasSuffix(")")) }
    .map { String($0).removingPercentEncoding ?? String($0) }
  var query = OrderedDictionary<String, String>()
  for pair in queryText.split(separator: "&") where !pair.isEmpty {
    let parts = pair.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
    let decode = { (text: Substring) in
      let spaced = text.replacingOccurrences(of: "+", with: " ")
      return spaced.removingPercentEncoding ?? spaced
    }
    query[decode(parts[0])] = parts.count > 1 ? decode(parts[1]) : ""
  }
  let table = R.routeTable
  if segments.isEmpty { return R.route(tag: table.root, params: query) }
  let patterns = (R.self as? any RoutableAddresses.Type).map { routePatterns(of: $0) } ?? [:]
  var candidates: [(order: (Int, Int, Int), tag: String, pattern: [RoutePatternSegment], names: [String: String])] = []
  for (index, (tag, labels)) in table.routes.enumerated() {
    let pattern = patterns[tag].flatMap(parseRoutePattern)
      ?? [RoutePatternSegment(prefix: routeSegmentName(tag), param: nil)] + labels.map { RoutePatternSegment(prefix: "", param: $0) }
    let rank: Int = switch pattern.first {
    case .some(let first) where first.param == nil: 0
    case .some(let first) where first.rest: 3
    case .some(let first) where !first.prefix.isEmpty: 1
    case .some: 2
    case .none: 0
    }
    let names = patterns[tag].map(routeQueryNames) ?? [:]
    candidates.append(((rank * 2 + (pattern.last?.rest == true ? 1 : 0), pattern.filter { $0.param != nil }.count, index), tag, pattern, names))
  }
  candidates.sort { $0.order < $1.order }
  for candidate in candidates {
    guard var params = matchRoutePattern(candidate.pattern, segments) else { continue }
    for label in table.routes[candidate.tag] ?? [] where params[label] == nil {
      // Under the name the pattern's query gives it (`?screen=:startsAt`), else its label.
      if let value = query[candidate.names[label] ?? label] { params[label] = value }
    }
    if let route = R.route(tag: candidate.tag, params: params) { return route }
  }
  return R(path: String(address))
}

private func routePatterns<A: RoutableAddresses>(of type: A.Type) -> OrderedDictionary<String, String> { A.routePatterns }

/// Whether an address leaves the app: a scheme (`https:`, `mailto:`) or `//host`.
func isExternalAddress(_ href: String) -> Bool {
  if href.hasPrefix("//") { return true }
  guard let first = href.first, first.isASCII, first.isLetter else { return false }
  for c in href.dropFirst() {
    if c == ":" { return true }
    if !(c.isASCII && (c.isLetter || c.isNumber || "+.-".contains(c))) { return false }
  }
  return false
}

/// `push(href: "/p/42")`: goes to an address as expo-router's router does, from a view or from any function (Android's
/// `navigationAddress`). A path the app has a route for opens that route in the stack a bare `push(route)` goes to, pushed over the screen
/// in front (the root or a tab selected with nothing over it); a URL with a scheme or `//host` opens outside the app (`Browser.open`). A
/// path no route names opens nothing. Callable from any code: Bloom code runs on the main actor, which this asserts.
public func push(href: String, transition: NavigationTransition = .automatic) { openAddress(href, replacing: false) }

/// `replace(href: "/")`: goes to an address as `push(href:)` does, in place of the screen in front.
public func replace(href: String, transition: NavigationTransition = .automatic) { openAddress(href, replacing: true) }

/// `href` with `params` as Expo Router writes the URL a route pushes (the DOM's `routeHref`): each `[name]` segment is its param
/// (`[...name]`, a list, each item a segment), a `(group)` segment is no part of the path, and the params left over are the query, in the
/// order they were written.
public func routeHref(_ href: String, _ params: [(String, Any?)] = []) -> String {
  var left = params.filter { $0.1 != nil }
  // Split, not indexed: the runtime's `String` answers `firstIndex(of:)` with an `Int` (Bloom's), which a `String` is not subscripted by.
  let atHash = href.split(separator: "#", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
  let beforeHash = atHash[0]
  let hash = atHash.count > 1 ? "#" + atHash[1] : ""
  let atQuery = beforeHash.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
  let path = atQuery[0]
  let query = atQuery.count > 1 ? atQuery[1] : ""
  let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))
  let encode = { (text: String) in text.addingPercentEncoding(withAllowedCharacters: allowed) ?? text }
  var segments: [String] = []
  for segment in path.split(separator: "/", omittingEmptySubsequences: false).map(String.init) {
    if segment.count > 2 && segment.hasPrefix("(") && segment.hasSuffix(")") { continue }
    guard segment.hasPrefix("["), segment.hasSuffix("]"), segment.count > 2 else { segments.append(segment); continue }
    var name = String(segment.dropFirst().dropLast())
    let spread = name.hasPrefix("...")
    if spread { name = String(name.dropFirst(3)) }
    guard let at = left.firstIndex(where: { $0.0 == name }), let value = left[at].1 else { segments.append(segment); continue }
    left.remove(at: at)
    if spread, let list = value as? [Any] {
      segments.append(contentsOf: list.map { encode(String(describing: $0)) })
    } else {
      segments.append(encode(String(describing: value)))
    }
  }
  var pairs = query.split(separator: "&").map(String.init).filter { !$0.isEmpty }
  for (name, value) in left { pairs.append("\(encode(name))=\(encode(String(describing: value!)))") }
  let joined = segments.joined(separator: "/")
  let rest = pairs.joined(separator: "&")
  return (joined.isEmpty ? "/" : joined) + (rest.isEmpty ? "" : "?" + rest) + hash
}

/// `navigate("/p/[id]", id: 42, replace:)`'s press: the address `routeHref` writes, opened as `push(href:)` opens one.
public func navigateAddress(_ href: String, _ params: [(String, Any?)] = [], replacing: Bool = false) {
  openAddress(routeHref(href, params), replacing: replacing)
}

private func openAddress(_ href: String, replacing: Bool) {
  if href.isEmpty { return }
  if isExternalAddress(href) {
    if let url = BloomURL(string: href.hasPrefix("//") ? "https:" + href : href) { Browser.open(url) }
    return
  }
  MainActor.assumeIsolated { _ = BloomRouter.current?.open(href: href, replacing: replacing) }
}

/// The route `href` names in the enum `R` (when it is `Routable`), type-erased for the router.
func routeOfAddress<R>(_ href: String, erasing type: R.Type) -> AnyHashable? {
  guard let routable = type as? any Routable.Type else { return nil }
  return erasedRoute(href, routable)
}

private func erasedRoute<R: Routable>(_ href: String, _ type: R.Type) -> AnyHashable? {
  routeOfAddress(href, as: type).map { AnyHashable($0) }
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
    // A control in the link's content (a row's Follow, its ⋯) is a press inside the link's (`BloomPressScope`): a tap on it is the
    // control's, and the link neither pushes nor dims for it.
    BloomPressScopeHost(label: label) { inner, innerHeld in
      SwiftUI.Button(action: { push(route) }) { inner }
        .buttonStyle(BloomLinkPress(innerHeld: innerHeld))
    }
    .accessibilityAddTraits(.isLink)
    .bloomControlFrame()
  }
}

/// `NavigationLink`'s press: the plain style's dimming while held (no paint of its own), none while a control inside it is held.
private struct BloomLinkPress: ButtonStyle {
  var innerHeld = false

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .opacity(configuration.isPressed && !innerHeld ? 0.75 : 1)
      .contentShape(Rectangle())
      .modifier(BloomReportPress(pressed: configuration.isPressed))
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

/// Back to the screen under this one (or closes the sheet in front). A screen opened with `present(route)` that goes so hands back
/// nothing (the router answers it as the screen leaves).
public func dismiss() {
  MainActor.assumeIsolated { BloomRouter.current?.back() }
}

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
  let destinations: [R]
  /// `action:`: the bar's primary action (a FAB), the companion beside the tabs.
  let action: AnyView?
  let destination: (R) -> Destination
  @StateObject private var router = BloomRouter()
  /// The tabs opened so far: a tab is built the first time it is in front, and kept after (as the web's and Android's tabs:
  /// a tab never opened runs none of its screen's tasks, such as a signed-out screen's sign-in).
  @State private var visited: Set<Int> = []
  @Environment(\.bloomTabBarStyle) private var tabBarStyle
  @Environment(\.bloomPalette) private var palette
  /// The `NavigationPanel` the stack is drawn in (NavigationPanel.swift), none for the page's own stack.
  @Environment(\.bloomPanelHost) private var panelHost
  /// What each tab's page scrolls, by its index (ScrollToTop.swift): the tab pressed again takes its page back to the top first.
  @State private var scrolls = BloomScrollPages()

  /// `beside:` routes are pushed: iOS has no trailing companion of a route yet (a phone never has the room), never a sheet.
  public init(root: R, tabs: [Bloom.Tab<R>] = [], sheets: [R] = [], related: [R] = [], beside: [R] = [], destinations: [R] = [], depthMotion: Bool = false, @ViewBuilder destination: @escaping (R) -> Destination) {
    self.root = root
    self.tabs = tabs
    self.sheets = sheets + related
    self.destinations = destinations
    self.action = nil
    self.destination = destination
  }

  /// With `action:`, the bar's primary action beside the tabs (Bloom's `FAB`), folding with the island as the page scrolls.
  public init<Action: View>(root: R, tabs: [Bloom.Tab<R>] = [], sheets: [R] = [], related: [R] = [], beside: [R] = [], destinations: [R] = [], action: Action?, depthMotion: Bool = false,
                            @ViewBuilder destination: @escaping (R) -> Destination) {
    self.root = root
    self.tabs = tabs
    self.sheets = sheets + related
    self.destinations = destinations
    self.action = action.map { AnyView($0) }
    self.destination = destination
  }

  public var body: some View {
    Group {
      if tabBarStyle == .system && !tabs.isEmpty {
        TabView(selection: selection) {
          ForEach(Array(tabs.enumerated()), id: \.offset) { index, tab in
            stack(index, tab.route)
              .tabItem {
                Icon(TabGlyph.named(tab.icon, selected: router.selected == index))
                SwiftUI.Text(verbatim: tab.title)
              }
              // The system bar's own badge: the count's words (`99+` past 99); it draws no dot.
              .badge(tab.marker.flatMap { GlyphBadgePlacement.label($0.count) }.map { SwiftUI.Text(verbatim: $0) })
              .tag(index)
          }
        }
      } else {
        // One bottom toolbar for the whole stack, built once: the screen in front asks it for a mode (`.bottomToolbar(mode)`) and it
        // morphs, pads the pages by its live room and folds as they scroll.
        BottomToolbarHost(
          items: tabs.map { BloomTabItem($0) },
          selection: selection,
          action: action,
          pages: pages)
      }
    }
    .environment(\.bloomInsideNavigation, true)
    // A `sheets:` route (`push`, `present`): the system's sheet over the stack, its own stack inside for the screen's toolbar. Its
    // drag down writes the router's sheet away, as `dismiss()` does, so a presentation of it is answered with nothing.
    .sheet(item: Binding(
      get: { router.sheet.map(BloomSheetRoute.init) },
      set: { if $0 == nil { router.sheet = nil } }
    )) { item in
      if let route = item.route.base as? R {
        SwiftUI.NavigationStack { destination(route) }
      }
    }
    .onAppear {
      router.sheetRoutes = Set(sheets.map { AnyHashable($0) })
      // `push(href:)`'s addresses, read in the stack's route enum.
      router.routeOfHref = { routeOfAddress($0, erasing: R.self) }
      router.rootRoute = AnyHashable(root)
      router.tabRoutes = tabs.map { AnyHashable($0.route) }
      router.destinations = destinations.map { AnyHashable($0) }
      // In a panel, the stack is the one a bare `push` drives only while its panel is the active one.
      panelHost?.router = router
      if panelHost?.isActive ?? true { BloomRouter.current = router }
    }
  }

  /// The stack's pages: its root, or each tab's stack (built the first time it is in front and kept after). Only the tab in front
  /// speaks to the toolbar and drives its fold.
  @ViewBuilder private var pages: some View {
    if tabs.isEmpty {
      stack(0, root)
    } else {
      SwiftUI.ZStack {
        ForEach(Array(tabs.enumerated()), id: \.offset) { index, tab in
          let front = router.selected == index
          if front || visited.contains(index) {
            stack(index, tab.route)
              .opacity(front ? 1 : 0)
              .allowsHitTesting(front)
              .accessibilityHidden(!front)
              .transformPreference(BloomScrollOffsetKey.self) { if !front { $0 = 0 } }
              .bloomBottomToolbarSilenced(!front)
              .environment(\.bloomInSight, front)
              .onAppear { visited.insert(index) }
          }
        }
      }
    }
  }

  /// The tabs' selection: a tab chosen is in front; the tab in front pressed again pops what was pushed on its page, else takes its page back
  /// to its top (the one scroll-to-top request, ScrollToTop.swift), and at the top is the screen's reselect (`Tab.onReselect`), as the web's
  /// and Android's bars do.
  private var selection: Binding<Int> {
    Binding(
      get: { router.selected },
      set: { index in
        guard index == router.selected, tabs.indices.contains(index) else {
          router.selected = index
          return
        }
        if !(router.paths[index] ?? []).isEmpty {
          router.paths[index] = []
        } else if !scrolls.page(index).toTop() {
          tabs[index].reselect?()
        }
      })
  }

  private func stack(_ index: Int, _ start: R) -> some View {
    let path = Binding<[AnyHashable]>(
      get: { router.paths[index] ?? [] },
      set: { router.paths[index] = $0 })
    // The back swipe (BackGesture.swift): each screen pushed follows it whether or not it shows the system's back button.
    // Each screen on the theme's page colour, under the bars too (the system's is white): the web's page and Android's
    // screens are the palette's background.
    let page = palette.color(.background)
    return SwiftUI.NavigationStack(path: path) {
      destination(start)
        .bloomBackGesture()
        .background(page.ignoresSafeArea())
        .bloomBottomToolbarDepth(0)
        .navigationDestination(for: AnyHashable.self) { route in
          if let r = route.base as? R {
            // A screen pushed by a press on a shared view zooms out of it (`.sharedElement`, SharedElement.swift). Its place in the
            // stack says whether it is the screen in front, whose mode the toolbar takes (every screen of the stack publishes one).
            let depth = (router.paths[index] ?? []).lastIndex(of: route).map { $0 + 1 } ?? 1
            destination(r).bloomBackGesture().background(page.ignoresSafeArea()).bloomSharedDestination(route)
              .bloomBottomToolbarDepth(depth)
          }
        }
    }
    .bloomSharedElementScope()
    .environment(\.bloomScrollTargets, scrolls.page(index))
  }
}

/// The router's sheet route, as the system's `.sheet(item:)` takes it.
struct BloomSheetRoute: Identifiable {
  let route: AnyHashable
  var id: AnyHashable { route }
}

extension BloomTabItem {
  /// A stack's or a bar's `Tab`: its title, its glyph and selected glyph by name, its badge.
  init<R>(_ tab: Bloom.Tab<R>) {
    self.init(tab.title, glyph: TabGlyph.named(tab.icon, selected: false), selected: TabGlyph.named(tab.icon, selected: true), badge: tab.marker)
  }
}

/// A bar placed by a screen, using the same descriptors, selection and scrub as its tab navigator, drawn as the stack's toolbar is (the
/// island on the one glass, BottomToolbarModes.swift) in `.tabs`. Its companion slot holds `.onSearch(action, label)` (search, the one
/// Button, round, on the toolbar's glass in the neutral tone, as tall as the island and folding with it) or else `.action(view)` (a FAB);
/// `.accessory(view)` is a view on its own glass capsule docked above the island (a mini player), as the DOM and Android draw them; the
/// view the app shows from anywhere (`BottomAccessory`, a call minimised) takes its place while it is up.
public struct BottomBar: View {
  let tabs: [Bloom.Tab<String>]
  private var binding: Binding<String>?
  private var actionView: AnyView?
  private var aboveView: AnyView?
  private var search: (@MainActor () -> Void)?
  /// The search button's name: the app's, else Bloom's word (`String.common(.search)`, in the reader's language).
  private var searchName: String?
  private var appearance: Tokens.BottomBarStyle = .glass
  @State private var actionWidth = 0.0

  public init(_ tabs: Bloom.Tab<String>...) { self.tabs = tabs }
  public init(_ tabs: [Bloom.Tab<String>]) { self.tabs = tabs }
  public func selection(_ value: Binding<String>) -> Self { var copy = self; copy.binding = value; return copy }
  public func style(_ value: Tokens.BottomBarStyle) -> Self { var copy = self; copy.appearance = value; return copy }
  public func action<Accessory: View>(_ view: Accessory) -> Self {
    var copy = self; copy.actionView = AnyView(view); return copy
  }
  public func onSearch(_ action: @escaping @MainActor () -> Void, _ label: String? = nil) -> Self {
    var copy = self; copy.search = action; copy.searchName = label; return copy
  }
  public func accessory<Above: View>(@ViewBuilder _ content: () -> Above) -> Self {
    var copy = self; copy.aboveView = AnyView(content()); return copy
  }
  public func accessory<Above: View>(_ view: Above) -> Self {
    var copy = self; copy.aboveView = AnyView(view); return copy
  }

  @Environment(\.bloomSearchReplacesTabs) private var searching
  private var bare: Bool { appearance == .bare }

  private func scene(width: Double) -> BottomToolbarScene {
    var scene = BottomToolbarScene()
    scene.width = width
    scene.tabCount = tabs.count
    scene.bare = bare
    scene.tabsCompanion = search != nil ? .search : actionView != nil ? .action : .none
    scene.actionWidth = actionWidth
    return scene
  }

  public var body: some View {
    if !searching { rail }
  }

  @ViewBuilder private var rail: some View {
    let selection = Binding(get: { tabs.firstIndex { $0.route == binding?.wrappedValue } ?? -1 },
                            set: { index in if tabs.indices.contains(index) { binding?.wrappedValue = tabs[index].route } })
    let items = tabs.map { BloomTabItem($0) }
    SwiftUI.VStack(spacing: BottomBarMetrics.accessoryGap) {
      // The view the app shows from anywhere (`BottomAccessory`) in place of the bar's own while it is up.
      if let above = BloomShellAccessories.shared.front ?? aboveView {
        BottomAccessoryCapsule(view: above)
      }
      GeometryReader { proxy in
        let scene = scene(width: Double(proxy.size.width))
        BottomToolbarRow(
          layout: BottomToolbarGeometry.layout(scene), scene: scene, mode: nil, items: items, selection: selection,
          appearance: appearance, search: search.map { BottomToolbarSearch(action: $0, label: searchName ?? String.common(.search)) }, action: actionView,
          focused: .constant(false), actionWidth: $actionWidth, closeSearch: {})
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
      .frame(height: CGFloat(BloomTabBarMetrics.islandHeight(minimized: 0, bare: bare)))
      .padding(.bottom, bare ? CGFloat(BloomTabBarMetrics.bareBottomGap) : 0)
    }
  }
}

/// The bottom bar's accessory (the DOM's `nodes.css`).
enum BottomBarMetrics {
  static let accessoryHeight: CGFloat = 52
  static let accessoryGap: CGFloat = 8
  static let accessoryMaxWidth: CGFloat = 560
}

/// A tab's glyph by its Bloom icon name (`"home"`), filled when selected.
enum TabGlyph {
  static func named(_ name: String, selected: Bool) -> Glyph {
    switch name {
    case "settings": Glyph.named("settings3", selected: selected)
    case "notifications": Glyph.named("notification", selected: selected)
    case "profile": Glyph.named("user", selected: selected)
    default: Glyph.named(name, selected: selected)
    }
  }
}

/// An action's glyph by its Bloom icon name (a reply's Gallery and GIF), else the tab's table.
enum BloomGlyphName {
  static func named(_ name: String) -> Glyph {
    switch name {
    case "image", "picture": .image
    case "gallery": .gallery
    case "gif": .fileGif
    case "camera": .camera
    case "mic", "microphone": .mic
    case "close": .close
    default: TabGlyph.named(name, selected: false)
    }
  }
}
#endif
