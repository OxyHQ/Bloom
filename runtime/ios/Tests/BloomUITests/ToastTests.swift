#if canImport(SwiftUI)
import Bloom
import SwiftUI
import Testing
@testable import BloomUI

@MainActor struct ToastTests {
  @Test func aToastStaysThreeSecondsAndALoadingOneUntilDismissed() {
    #expect(BloomToasts.duration(of: BloomToast(type: "success", title: "Saved")) == 3000)
    #expect(BloomToasts.duration(of: BloomToast(type: nil, title: "Saved")) == 3000)
    #expect(BloomToasts.duration(of: BloomToast(type: "loading", title: "Uploading")) == nil)
    #expect(BloomToasts.duration(of: BloomToast(type: "loading", title: "Uploading", duration: 500)) == 500)
  }

  @Test func aPersistentToastStaysUntilDismissedWhateverItsDuration() {
    #expect(BloomToasts.duration(of: BloomToast(type: nil, title: "Models", persistent: true)) == nil)
    #expect(BloomToasts.duration(of: BloomToast(type: nil, title: "Models", duration: 500, persistent: true)) == nil)
    #expect(BloomToasts.duration(of: BloomToast(type: nil, title: "Models", persistent: false)) == 3000)
  }

  @Test func aToastAsksWithTwoAnswers() {
    let store = BloomToasts()
    store.show(BloomToast(
      type: nil, title: "Models on your own computer", description: "Your Gemies can answer with it.", id: "local-models-invite",
      persistent: true, action: "Look for them", onAction: {}, secondaryAction: "Not now", onSecondaryAction: {}))
    let entry = store.entries[0]
    #expect(entry.action == "Look for them")
    #expect(entry.secondaryAction == "Not now")
    #expect(entry.onSecondaryAction != nil)
    #expect(entry.durationMs == nil)
    // The callable takes the same options, in the order it declares them.
    toast("Saved", persistent: true, action: "Open", onAction: {}, secondaryAction: "Dismiss", onSecondaryAction: {})
    toast.info("Saved", persistent: true, secondaryAction: "Dismiss")
    toast.dismiss()
  }

  @Test func aToastWithTheIdOfOneOnScreenReplacesIt() {
    let store = BloomToasts()
    let first = store.show(BloomToast(type: "info", title: "Saved to A", id: "watch-save"))
    store.show(BloomToast(type: "error", title: "Failed"))
    let again = store.show(BloomToast(type: "info", title: "Saved to B", id: "watch-save"))
    #expect(first == again)
    #expect(store.entries.map(\.title) == ["Saved to B", "Failed"])
    #expect(store.entries[0].generation > store.entries[1].generation)
  }

  @Test func dismissTakesOneToastOrEvery() {
    let store = BloomToasts()
    let a = store.show(BloomToast(type: nil, title: "a"))
    store.show(BloomToast(type: nil, title: "b", dismissible: false))
    store.dismiss(a)
    #expect(store.entries.map(\.title) == ["b"])
    #expect(store.entries[0].dismissible == false)
    store.dismiss()
    #expect(store.entries.isEmpty)
  }

  @Test func theStackDrawsTheNewestThree() {
    let store = BloomToasts()
    for n in 1...5 { store.show(BloomToast(type: nil, title: "\(n)")) }
    #expect(store.shown.map(\.title) == ["3", "4", "5"])
  }

  @Test func theRowsBehindAreNarrowerAndLifted() {
    #expect(BloomToastMetrics.stackScale(behind: 0, rowWidth: 400) == 1)
    #expect(BloomToastMetrics.stackScale(behind: 1, rowWidth: 400) == 0.96)
    #expect(BloomToastMetrics.stackScale(behind: 2, rowWidth: 400) == 0.92)
    #expect(BloomToastMetrics.stackScale(behind: 2, rowWidth: 60) == 0.8)
    #expect(BloomToastMetrics.lift(behind: 2) == 16)
    #expect(BloomToastMetrics.maxRowWidth == 432)
    #expect(BloomToastMetrics.swipeDismisses(-150, rowWidth: 400))
    #expect(!BloomToastMetrics.swipeDismisses(-100, rowWidth: 400))
  }

  @Test func theHostThatAppearedLastDrawsAndTheOneBeforeItAgainOnceItGoes() {
    final class Host {}
    let store = BloomToasts()
    let thread = ObjectIdentifier(Host.self)
    let sheet = ObjectIdentifier(BloomToasts.self)
    #expect(store.hosts.isEmpty)
    store.enter(host: thread)
    store.enter(host: sheet)
    #expect(store.hosts.last == sheet)
    store.leave(host: sheet)
    #expect(store.hosts.last == thread)
    // A host that appears again (popped back to) is in front again, once.
    store.enter(host: sheet)
    store.enter(host: thread)
    #expect(store.hosts == [sheet, thread])
    store.leave(host: thread)
    store.leave(host: sheet)
    #expect(store.hosts.isEmpty)
    #expect(BloomToastMetrics.hostGap == 16)
  }

  @Test func eachKindHasItsDiscAndGlyph() {
    #expect(BloomToastMetrics.paint("success").disc == .successSubtle)
    #expect(BloomToastMetrics.paint("error").ink == .errorText)
    #expect(BloomToastMetrics.paint(nil).disc == .mutedFill)
    #expect(BloomToastMetrics.glyph("warning")?.name == Glyph.alertFill.name)
    #expect(BloomToastMetrics.glyph("loading") == nil)
    #expect(BloomToastMetrics.glyph(nil) == nil)
  }
}

/// A route enum as the backend writes it, with Gemies's `@route` patterns.
private enum AddressRoute: RoutableAddresses {
  case alia
  case handle(handle: String)
  case gemieDetail(handle: String)
  case gemie(handle: String)
  case conversation(id: String)
  case settings(page: String?)
  case trendGraph
  case search(q: String?)
  case login(startsAt: String?)
  case notFound(path: [String])

  static let routeTable = RouteTable(
    root: "alia",
    routes: ["alia": [], "handle": ["handle"], "gemieDetail": ["handle"], "gemie": ["handle"], "conversation": ["id"],
      "settings": ["page"], "trendGraph": [], "search": ["q"], "login": ["startsAt"], "notFound": ["path"]])
  static let routePatterns: OrderedDictionary<String, String> = [
    "handle": "/:handle", "gemieDetail": "/@:handle/details", "gemie": "/@:handle", "conversation": "/c/:id",
    "settings": "/settings/:page", "search": "/search", "login": "/login?screen=:startsAt", "notFound": "/*path",
  ]

  var routeTag: String {
    switch self {
    case .alia: "alia"
    case .handle: "handle"
    case .gemieDetail: "gemieDetail"
    case .gemie: "gemie"
    case .conversation: "conversation"
    case .settings: "settings"
    case .trendGraph: "trendGraph"
    case .search: "search"
    case .login: "login"
    case .notFound: "notFound"
    }
  }

  var routeValues: [String] {
    switch self {
    case .alia, .trendGraph: []
    case .handle(let v), .gemieDetail(let v), .gemie(let v), .conversation(let v): [v]
    case .settings(let v), .search(let v): v.map { [$0] } ?? []
    case .login: []
    case .notFound(let v): [v.joined(separator: "/")]
    }
  }

  static func route(tag: String, params: OrderedDictionary<String, String>) -> AddressRoute? {
    switch tag {
    case "alia": return .alia
    case "handle": return params["handle"].map { .handle(handle: $0) }
    case "gemieDetail": return params["handle"].map { .gemieDetail(handle: $0) }
    case "gemie": return params["handle"].map { .gemie(handle: $0) }
    case "conversation": return params["id"].map { .conversation(id: $0) }
    case "settings": return .settings(page: params["page"])
    case "trendGraph": return .trendGraph
    case "search": return .search(q: params["q"])
    case "login": return .login(startsAt: params["startsAt"])
    case "notFound": return params["path"].map { .notFound(path: $0.split(separator: "/").map(String.init)) }
    default: return nil
    }
  }
}

/// The same enum without patterns (a backend that writes none): each case is its kebab-case name then its values.
private enum PlainRoute: Routable {
  case home, trendGraph, post(id: String)
  static let routeTable = RouteTable(root: "home", routes: ["home": [], "trendGraph": [], "post": ["id"]])
  var routeTag: String {
    switch self {
    case .home: "home"
    case .trendGraph: "trendGraph"
    case .post: "post"
    }
  }
  var routeValues: [String] { if case .post(let id) = self { [id] } else { [] } }
  static func route(tag: String, params: OrderedDictionary<String, String>) -> PlainRoute? {
    switch tag {
    case "home": .home
    case "trendGraph": .trendGraph
    case "post": params["id"].map { .post(id: $0) }
    default: nil
    }
  }
}

struct AddressTests {
  @Test func anAddressIsTheRouteItsPatternNames() {
    #expect(routeOfAddress("/", as: AddressRoute.self) == .alia)
    #expect(routeOfAddress("/c/42", as: AddressRoute.self) == .conversation(id: "42"))
    #expect(routeOfAddress("/c/a%20b#top", as: AddressRoute.self) == .conversation(id: "a b"))
    // A literal first segment before a prefix and a parameter, before a bare parameter, before a catch-all.
    #expect(routeOfAddress("/@pepe", as: AddressRoute.self) == .gemie(handle: "pepe"))
    #expect(routeOfAddress("/@pepe/details", as: AddressRoute.self) == .gemieDetail(handle: "pepe"))
    #expect(routeOfAddress("/pepe", as: AddressRoute.self) == .handle(handle: "pepe"))
    #expect(routeOfAddress("/a/b/c", as: AddressRoute.self) == .notFound(path: ["a", "b", "c"]))
    // An Optional last value may be left off; a label the path does not name is the query's.
    #expect(routeOfAddress("/settings", as: AddressRoute.self) == .settings(page: nil))
    #expect(routeOfAddress("/settings/memory", as: AddressRoute.self) == .settings(page: "memory"))
    #expect(routeOfAddress("/search?q=red+fox", as: AddressRoute.self) == .search(q: "red fox"))
    // A value whose name in the query is not its label (`@query("screen") let startsAt`) is read under that name, never its label.
    #expect(routeOfAddress("/login?screen=signup", as: AddressRoute.self) == .login(startsAt: "signup"))
    #expect(routeOfAddress("/login?startsAt=signup", as: AddressRoute.self) == .login(startsAt: nil))
    // A case without a pattern is its kebab-case name; group segments are skipped; a deep link's path is read.
    #expect(routeOfAddress("/(tabs)/trend-graph", as: AddressRoute.self) == .trendGraph)
    #expect(routeOfAddress("gemies://c/7", as: AddressRoute.self) == .conversation(id: "7"))
    #expect(routeOfAddress("https://gemies.ai/@pepe", as: AddressRoute.self) == .gemie(handle: "pepe"))
  }

  @Test func withoutPatternsAnAddressIsTheCaseNameThenItsValues() {
    #expect(routeOfAddress("/post/42", as: PlainRoute.self) == .post(id: "42"))
    #expect(routeOfAddress("/trend-graph", as: PlainRoute.self) == .trendGraph)
    // `href(route)`'s own spelling reads back too.
    #expect(routeOfAddress(href(PlainRoute.trendGraph), as: PlainRoute.self) == .trendGraph)
    #expect(routeOfAddress("/nowhere/at/all", as: PlainRoute.self) == nil)
  }

  @Test func theRouterErasesTheStacksRouteType() {
    #expect(routeOfAddress("/c/9", erasing: AddressRoute.self) == AnyHashable(AddressRoute.conversation(id: "9")))
    #expect(routeOfAddress("/c/9", erasing: String.self) == nil)
  }

  @Test func anAddressWithASchemeOrAHostLeavesTheApp() {
    #expect(isExternalAddress("https://example.com/x"))
    #expect(isExternalAddress("mailto:a@b.c"))
    #expect(isExternalAddress("//example.com"))
    #expect(!isExternalAddress("/p/42"))
    #expect(!isExternalAddress("/@pepe"))
    #expect(!isExternalAddress("p/a:b"))
  }

  @Test func patternsParseAsTheCompilerParsesThem() {
    #expect(parseRoutePattern("/@:handle/details") == [
      RoutePatternSegment(prefix: "@", param: "handle"), RoutePatternSegment(prefix: "details", param: nil),
    ])
    #expect(parseRoutePattern("/*path") == [RoutePatternSegment(prefix: "", param: "path", rest: true)])
    #expect(parseRoutePattern("/") == nil)
    #expect(parseRoutePattern("/a//b") == nil)
    #expect(parseRoutePattern("/login?screen=:startsAt") == [RoutePatternSegment(prefix: "login", param: nil)])
    #expect(routeQueryNames("/login?screen=:startsAt&redirect-uri=:redirect") == ["startsAt": "screen", "redirect": "redirect-uri"])
    #expect(routeQueryNames("/login").isEmpty)
    #expect(routeSegmentName("trendGraph") == "trend-graph")
  }

  @MainActor @Test func anAddressOfATabOrTheRootSelectsIt() {
    let router = BloomRouter()
    router.routeOfHref = { routeOfAddress($0, erasing: AddressRoute.self) }
    router.rootRoute = AnyHashable(AddressRoute.alia)
    router.tabRoutes = [AnyHashable(AddressRoute.alia), AnyHashable(AddressRoute.settings(page: nil))]
    #expect(router.open(href: "/c/1", replacing: false))
    #expect(router.open(href: "/c/2", replacing: true))
    #expect(router.paths[0] == [AnyHashable(AddressRoute.conversation(id: "2"))])
    #expect(router.open(href: "/settings", replacing: false))
    #expect(router.selected == 1)
    #expect(router.open(href: "/", replacing: false))
    #expect(router.selected == 0 && router.paths[0] == [])
    // An address no route names opens nothing.
    router.routeOfHref = { routeOfAddress($0, erasing: PlainRoute.self) }
    #expect(!router.open(href: "/nowhere/at/all", replacing: false))
  }
}
#endif
