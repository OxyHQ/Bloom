// Bloom (navigation), the model without SwiftUI: `Routable` routes, their paths and deep
// links (`routing.ts`'s `routePath` / `routeOfPath`), `Tab`, and the router's stack, tabs and
// sheets (`router.ts`'s `RouterStore`) as a value, `RouterState`. BloomUI draws them and owns
// `NavigationStack`, `push`, `replace` and `dismiss`.
//
// `bloom build` reads the app's `Routable` enum; the emitter writes its conformance:
//
//     enum Route: Routable {
//       case feed, post(id: String), settings
//       static let routeTable = RouteTable(root: "feed", routes: ["feed": [], "post": ["id"], "settings": []])
//       var routeTag: String { switch self { case .feed: "feed"; case .post: "post"; case .settings: "settings" } }
//       var routeValues: [String] { if case .post(let id) = self { [id] } else { [] } }
//       static func route(tag: String, params: OrderedDictionary<String, String>) -> Route? {
//         switch tag { case "feed": .feed; case "post": params["id"].map { .post(id: $0) }; case "settings": .settings; default: nil }
//       }
//     }
import Foundation

/// An enum whose cases are the app's screens: `NavigationStack`'s routes.
public protocol Routable: Hashable, Sendable {
  /// The root case and every case's associated values' labels, in order.
  static var routeTable: RouteTable { get }
  /// The case's name.
  var routeTag: String { get }
  /// The associated values as text, in their labels' order (`String(describing:)` of each).
  var routeValues: [String] { get }
  /// The case `tag` with the parameters a path held (the case's reader types them), or `none`.
  static func route(tag: String, params: OrderedDictionary<String, String>) -> Self?
}

/// The app's route table, from its `Routable` enum.
public struct RouteTable: Equatable, Hashable, Sendable {
  /// The root case (the stack's first screen, `/`).
  public let root: String
  /// Every case, with its associated values' labels in order (its path's parameters).
  public let routes: OrderedDictionary<String, [String]>

  public init(root: String, routes: OrderedDictionary<String, [String]>) {
    self.root = root
    self.routes = routes
  }
}

/// A case's path: `/` for the root, `/post/42` for `post(id: "42")` (each value
/// percent-encoded as `encodeURIComponent`).
public func routePath(tag: String, values: [String], table: RouteTable) -> String {
  if tag == table.root { return "/" }
  return "/" + ([tag] + values.map(percentEncoded)).joined(separator: "/")
}

/// The route a path names (`/post/42`, `post/42`, a deep link's `demo://post/42` or a web URL's
/// `https://host/post/42?x=1`), the inverse of `routePath`; `none` when it names none. Each
/// parameter is the string the path holds.
public func routeOfPath(_ path: String, table: RouteTable) -> (tag: String, params: OrderedDictionary<String, String>)? {
  var rest = Substring(path)
  if let end = schemePrefixEnd(rest) {
    let scheme = rest[..<end].lowercased()
    rest = rest[end...]
    // A web URL's host is not a route; a custom scheme's "host" is the route's first segment.
    if scheme == "http://" || scheme == "https://" { rest = rest[(rest.firstIndex(of: "/") ?? rest.startIndex)...] }
  }
  if let cut = rest.firstIndex(where: { $0 == "?" || $0 == "#" }) { rest = rest[..<cut] }
  let segments = rest.split(separator: "/").map(String.init)
  guard let tag = segments.first else { return (table.root, [:]) }
  let values = segments.dropFirst()
  guard let labels = table.routes[tag], labels.count == values.count else { return nil }
  var params = OrderedDictionary<String, String>()
  for (label, value) in zip(labels, values) {
    guard let decoded = decodeURIComponent(value) else { return nil }
    params[label] = decoded
  }
  return (tag, params)
}

/// The end of a leading `scheme://` (JS's `/^[a-z][a-z0-9+.-]*:\/\//i`).
private func schemePrefixEnd(_ s: Substring) -> Substring.Index? {
  guard let first = s.first, first.isASCII, first.isLetter else { return nil }
  var i = s.index(after: s.startIndex)
  while i < s.endIndex, s[i].isASCII, s[i].isLetter || s[i].isNumber || "+.-".contains(s[i]) { i = s.index(after: i) }
  guard s[i...].hasPrefix("://") else { return nil }
  return s.index(i, offsetBy: 3)
}

extension Routable {
  /// The route's address (`"/post/42"`): what a deep link or a web URL to it reads.
  public var path: String { routePath(tag: routeTag, values: routeValues, table: Self.routeTable) }

  /// The route `path` names (a path, a deep link, a web URL), or `none`.
  public init?(path: String) {
    guard let found = routeOfPath(path, table: Self.routeTable), let route = Self.route(tag: found.tag, params: found.params) else {
      return nil
    }
    self = route
  }
}

/// The address of `route` (`"/post/42"`).
public func href<R: Routable>(_ route: R) -> String { route.path }

/// A page of the tab bar: its route (a case without associated values), its title and its icon
/// (a Bloom icon name, `"home"`). Named as Bloom names it; generated code that also imports
/// SwiftUI (whose `Tab` is a view) spells this one `Bloom.Tab` where both are visible.
public struct Tab<R> {
  public let route: R
  public let title: String
  public let icon: String
  /// A mark that something new is there (`.badge(.dot)`).
  public var marker: TabBadge?
  /// What a press runs instead of selecting the tab (`.onSelect { }`).
  public var action: (@MainActor () -> Void)?
  /// A person's picture in the glyph's place (`.avatar(…)`).
  public var picture: DestinationAvatar?
  /// What a press on the tab already in front, at its root, runs (`.onReselect { }`).
  public var reselect: (@MainActor () -> Void)?

  public init(
    route: R, title: String, icon: String, marker: TabBadge? = nil, action: (@MainActor () -> Void)? = nil,
    picture: DestinationAvatar? = nil, reselect: (@MainActor () -> Void)? = nil
  ) {
    self.route = route
    self.title = title
    self.icon = icon
    self.marker = marker
    self.action = action
    self.picture = picture
    self.reselect = reselect
  }

  /// The tab with a badge on it (`nil` takes it off).
  public func badge(_ badge: TabBadge?) -> Tab<R> { var t = self; t.marker = badge; return t }
  /// The tab whose press runs `action` instead of selecting it.
  public func onSelect(_ action: @escaping @MainActor () -> Void) -> Tab<R> { var t = self; t.action = action; return t }
  /// The tab whose press, while it is in front at its root, runs `action`.
  public func onReselect(_ action: @escaping @MainActor () -> Void) -> Tab<R> { var t = self; t.reselect = action; return t }
  /// The tab with a person's picture in its glyph's place.
  public func avatar(_ picture: DestinationAvatar?) -> Tab<R> { var t = self; t.picture = picture; return t }
}

extension Tab: @unchecked Sendable where R: Sendable {}
extension Tab: Equatable where R: Equatable {
  public static func == (a: Tab<R>, b: Tab<R>) -> Bool {
    a.route == b.route && a.title == b.title && a.icon == b.icon && a.marker == b.marker && a.picture == b.picture
  }
}
extension Tab: Hashable where R: Hashable {
  public func hash(into hasher: inout Hasher) {
    hasher.combine(route)
    hasher.combine(title)
    hasher.combine(icon)
  }
}

/// The colour of a tab's badge, by the role it speaks for (the app's accent by default).
public enum TabBadgeTone: String, Sendable, Equatable, Hashable {
  case accent, success, warning, danger, info
}

/// A mark on a tab that something new is there: a dot (`count` 0) or a number (above 99 reads `99+`).
public struct TabBadge: Equatable, Hashable, Sendable {
  public let count: Int
  public let tone: TabBadgeTone

  public init(count: Int = 0, tone: TabBadgeTone = .accent) {
    self.count = count
    self.tone = tone
  }

  /// A dot, 6.5 points across, at the top end of the tab's glyph.
  public static var dot: TabBadge { TabBadge(count: 0, tone: .accent) }
  /// A number.
  public static func count(_ count: Int) -> TabBadge { TabBadge(count: count, tone: .accent) }
  /// The same badge in another tone.
  public func tinted(_ tone: TabBadgeTone) -> TabBadge { TabBadge(count: count, tone: tone) }
}

/// A person's picture in a destination's glyph place (a tab's, a sidebar row's): `url`, else the initial of `name`, else the empty
/// avatar; a skeleton disc while `loading`.
public struct DestinationAvatar: Equatable, Hashable, Sendable {
  public let url: String?
  public var name: String?
  public var loading: Bool

  public init(url: String?, name: String? = nil, loading: Bool = false) {
    self.url = url
    self.name = name
    self.loading = loading
  }
}

/// What a screen asks of the app's bottom toolbar (`docs/toolbar-contract.md` §10): the tabs, none, the tabs over a full-bleed page, a
/// search field or a reply composer on the island.
public enum BottomToolbarKind: Sendable, Equatable, Hashable {
  case tabs, hidden, docked, search, reply
}

/// One of a reply composer's actions at rest (Gallery, GIF): a Bloom icon name, its name for assistive technology and its press.
public struct BottomToolbarAction {
  public let icon: String
  public let label: String
  public let press: @MainActor () -> Void

  public init(icon: String, label: String, press: @escaping @MainActor () -> Void) {
    self.icon = icon
    self.label = label
    self.press = press
  }
}

/// `.bottomToolbar(mode)`: what the screen asks of the app's bottom toolbar (the standard library's `BottomToolbarMode`). The screen keeps
/// the field's words (`text`, `onText`); the toolbar draws the field. Its stored picture and send state are `picture` and `busy`, so the
/// builders `avatar(_:)` and `sending(_:)` keep their names (Swift names a method and a property apart).
public struct BottomToolbarMode {
  public let kind: BottomToolbarKind
  /// The search field's prompt, the reply's placeholder.
  public var prompt: String
  /// The field's words: the screen's own state, given back through `onText`.
  public var text: String
  public var onText: (@MainActor (String) -> Void)?
  /// The reader's picture at the reply's start, at rest.
  public var picture: DestinationAvatar?
  /// The reply's actions at rest; they give way once there are words.
  public var actions: [BottomToolbarAction]
  /// Search's submit, the reply's Send.
  public var submit: (@MainActor (String) -> Void)?
  /// The reply's Expand (↗).
  public var expand: (@MainActor (String) -> Void)?
  /// A send under way: Send waits and the field keeps its words.
  public var busy: Bool
  /// What search's close (×) does in place of Bloom's (`onClose(_:)`): the screen decides what comes next. None: × clears the words
  /// through `onText("")` and the toolbar goes back to the tabs until the screen asks for search again.
  public var close: (@MainActor () -> Void)?
  /// Preserved for shared code. Only the web renderer folds the entire tab row away.
  public var collapseToAccessory: Bool

  public init(
    kind: BottomToolbarKind, prompt: String = "", text: String = "", onText: (@MainActor (String) -> Void)? = nil,
    picture: DestinationAvatar? = nil, actions: [BottomToolbarAction] = [], submit: (@MainActor (String) -> Void)? = nil,
    expand: (@MainActor (String) -> Void)? = nil, busy: Bool = false, close: (@MainActor () -> Void)? = nil,
    collapseToAccessory: Bool = false
  ) {
    self.kind = kind
    self.prompt = prompt
    self.text = text
    self.onText = onText
    self.picture = picture
    self.actions = actions
    self.submit = submit
    self.expand = expand
    self.busy = busy
    self.close = close
    self.collapseToAccessory = collapseToAccessory
  }

  /// The tabs on the island, the companion button beside it.
  public static var tabs: BottomToolbarMode { BottomToolbarMode(kind: .tabs) }
  /// Shared screens using `.tabsWithAccessory` get the standard tabs on iOS.
  public static var tabsWithAccessory: BottomToolbarMode {
    BottomToolbarMode(kind: .tabs, collapseToAccessory: true)
  }
  /// No toolbar.
  public static var hidden: BottomToolbarMode { BottomToolbarMode(kind: .hidden) }
  /// The tabs, never folding while the screen is in front; the page is the room above them (a reel).
  public static var docked: BottomToolbarMode { BottomToolbarMode(kind: .docked) }
  /// The island as a search field.
  public static func search(_ prompt: String, text: String, onText: @escaping @MainActor (String) -> Void) -> BottomToolbarMode {
    BottomToolbarMode(kind: .search, prompt: prompt, text: text, onText: onText)
  }
  /// The island as a reply composer.
  public static func reply(_ placeholder: String, text: String, onText: @escaping @MainActor (String) -> Void) -> BottomToolbarMode {
    BottomToolbarMode(kind: .reply, prompt: placeholder, text: text, onText: onText)
  }

  /// The reader's picture at the reply's start.
  public func avatar(_ picture: DestinationAvatar?) -> BottomToolbarMode { var m = self; m.picture = picture; return m }
  /// One more action at rest (`icon`, a Bloom icon name; `label`, its name).
  public func action(_ icon: String, _ label: String, _ press: @escaping @MainActor () -> Void) -> BottomToolbarMode {
    var m = self; m.actions.append(BottomToolbarAction(icon: icon, label: label, press: press)); return m
  }
  /// What a submit does: search's, the reply's Send.
  public func onSubmit(_ action: @escaping @MainActor (String) -> Void) -> BottomToolbarMode { var m = self; m.submit = action; return m }
  /// What the reply's Expand (↗) does.
  public func onExpand(_ action: @escaping @MainActor (String) -> Void) -> BottomToolbarMode { var m = self; m.expand = action; return m }
  /// A send under way.
  public func sending(_ busy: Bool) -> BottomToolbarMode { var m = self; m.busy = busy; return m }
  /// What search's close (×) does in place of Bloom's: the screen decides what comes next (`mode = .tabs`).
  public func onClose(_ action: @escaping @MainActor () -> Void) -> BottomToolbarMode { var m = self; m.close = action; return m }
}

extension BottomToolbarAction: @unchecked Sendable {}
extension BottomToolbarMode: @unchecked Sendable {}

/// The router's state (`router.ts`'s `RouterStore`, as a value): the stack's entries (the root
/// first) and the tab in front. `push` of a tab or the root selects it; a `sheets:` route is
/// presented as a sheet; a deep link opens its route over the root.
public struct RouterState<R: Routable>: Hashable, Sendable {
  public struct Entry: Hashable, Sendable, Identifiable {
    /// Stable per entry (`root`, `post-3`).
    public let key: String
    public let route: R
    public let sheet: Bool
    public var id: String { key }
  }

  public let root: R
  public let tabs: [Tab<R>]
  public let sheets: [R]
  public private(set) var entries: [Entry] = []
  /// The tab in front (the root's tag without tabs).
  public private(set) var tab: String
  private var next = 0

  public init(root: R, tabs: [Tab<R>] = [], sheets: [R] = []) {
    self.root = root
    self.tabs = tabs
    self.sheets = sheets
    tab = root.routeTag
    entries = [entry(root)]
  }

  private mutating func entry(_ route: R) -> Entry {
    let tag = route.routeTag
    let key = tag == root.routeTag && next == 0 ? "root" : "\(tag)-\(next)"
    next += 1
    return Entry(key: key, route: route, sheet: sheets.contains { $0.routeTag == tag })
  }

  private func isTab(_ tag: String) -> Bool { tabs.contains { $0.route.routeTag == tag } }

  /// The routes over the root, in order (`NavigationStack(path:)`'s path, sheets included).
  public var path: [R] { entries.dropFirst().map(\.route) }

  /// Shows the tab `tag`, over nothing.
  public mutating func selectTab(_ tag: String) {
    guard let first = entries.first else { return }
    if tab == tag && entries.count == 1 { return }
    entries = [first]
    tab = tag
  }

  /// Goes to `route`: pushed, presented when it is a sheet, selected when it is a tab or the root.
  public mutating func push(_ route: R) {
    let tag = route.routeTag
    if isTab(tag) || tag == root.routeTag {
      selectTab(tag)
      return
    }
    entries.append(entry(route))
  }

  /// Goes to `route` in place of the screen in front.
  public mutating func replace(_ route: R) {
    let tag = route.routeTag
    if entries.count <= 1 || isTab(tag) || tag == root.routeTag {
      push(route)
      return
    }
    entries[entries.count - 1] = entry(route)
  }

  /// Back: the route in front, then the first tab. False when there is nowhere to go back to.
  @discardableResult
  public mutating func back() -> Bool {
    if entries.count > 1 {
      entries.removeLast()
      return true
    }
    if !tabs.isEmpty && tab != root.routeTag {
      selectTab(root.routeTag)
      return true
    }
    return false
  }

  /// The platform removed `key` (a sheet swiped away): it and what was over it go.
  public mutating func dismissed(_ key: String) {
    if let at = entries.firstIndex(where: { $0.key == key }), at > 0 { entries.removeSubrange(at...) }
  }

  /// A deep link or web URL: the route its path names, over the root. Whether it named one.
  @discardableResult
  public mutating func open(_ url: String) -> Bool {
    guard let route = R(path: url), let first = entries.first else { return false }
    let tag = route.routeTag
    if isTab(tag) || tag == root.routeTag {
      entries = [first]
      tab = tag
    } else {
      entries = [first, entry(route)]
    }
    return true
  }
}

// `NavigationStack`, `push`, `replace` and `dismiss` are BloomUI's (MainActor UI state over
// `RouterState`); only the pure model is here.
