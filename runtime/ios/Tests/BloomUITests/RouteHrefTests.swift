#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

/// `routeHref`, `navigate(…)`'s address on iOS, as the DOM's `routeHref` writes it: `[name]` segments filled, `[...name]` a list,
/// `(group)` segments dropped, the params left over the query after the address's own, the fragment last.
@Suite @MainActor struct RouteHrefTests {
  @Test func aRoutesSegmentsAreItsParamsAndTheRestTheQuery() {
    #expect(routeHref("/posts/[id]", [("id", 42)]) == "/posts/42")
    #expect(routeHref("/posts/[id]", [("id", 42), ("tab", "replies")]) == "/posts/42?tab=replies")
    #expect(routeHref("/(app)/search?q=a", [("page", 2)]) == "/search?q=a&page=2")
    #expect(routeHref("/docs/[...path]#top", [("path", ["a", "b c"])]) == "/docs/a/b%20c#top")
    #expect(routeHref("/posts/[id]", []) == "/posts/[id]")
    #expect(routeHref("/", [("none", nil)]) == "/")
  }
}
#endif
