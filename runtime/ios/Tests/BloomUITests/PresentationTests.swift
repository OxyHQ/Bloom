import Bloom
import Foundation
import Testing
@testable import BloomUI

/// `present(route)` / `complete(value)` / `canDismiss()` and the back swipe, as Android's `RouteEntry.presented` and the web's history
/// back: a presented screen that goes any way but `complete` (the system's back swipe writing the stack's path, the sheet's drag
/// writing its sheet away, `dismiss()`, a replace) answers its `present` with nothing.
@MainActor
@Suite(.serialized) struct PresentationTests {
  private func router(tabs: Int = 0, sheets: [String] = []) -> BloomRouter {
    let router = BloomRouter()
    router.sheetRoutes = Set(sheets.map { AnyHashable($0) })
    router.tabRoutes = (0..<tabs).map { AnyHashable("tab\($0)") }
    BloomRouter.current = router
    return router
  }

  /// Presents `route` and waits until its screen is open.
  private func presenting(_ route: String) async -> Task<String?, Never> {
    let before = BloomPresentations.open.count
    let task = Task { @MainActor () -> String? in await present(route) }
    while BloomPresentations.open.count == before { await Task.yield() }
    return task
  }

  #if canImport(SwiftUI)
  @Test func aStackLinkUsesTheAppForPathsAndTheSystemForExternalURLs() {
    let router = router()
    defer { BloomRouter.current = nil }
    let address = "/items/one%20two?mode=buy"
    router.routeOfHref = { $0 == address ? AnyHashable("detail") : nil }
    var external: [String] = []
    for href in [address, "/unknown", "https://example.org/", "//example.org/item", "mailto:hello@example.org"] {
      StackLink.follow(href) { external.append($0.absoluteString) }
    }
    #expect(router.paths[0] == [AnyHashable("detail")])
    #expect(external == ["https://example.org/", "https://example.org/item", "mailto:hello@example.org"])
  }
  #endif

  @Test func completeHandsTheValueBackAndCloses() async {
    let router = router()
    defer { BloomRouter.current = nil }
    let task = await presenting("picker")
    #expect(router.paths[0] == [AnyHashable("picker")])
    complete("chosen")
    #expect(await task.value == "chosen")
    #expect(router.paths[0] == [])
  }

  @Test func theBackSwipeAnswersNothing() async {
    let router = router()
    defer { BloomRouter.current = nil }
    let task = await presenting("picker")
    // What SwiftUI's interactive pop writes through the stack's path binding once the swipe is let go.
    router.paths[0] = []
    #expect(await task.value == nil)
    #expect(BloomPresentations.open.isEmpty)
  }

  @Test func dismissAnswersNothing() async {
    _ = router()
    defer { BloomRouter.current = nil }
    let task = await presenting("picker")
    dismiss()
    #expect(await task.value == nil)
  }

  @Test func aScreenOverThePresentedOneGoingBackLeavesItWaiting() async {
    let router = router()
    defer { BloomRouter.current = nil }
    let task = await presenting("picker")
    router.push(AnyHashable("detail"))
    dismiss()
    #expect(BloomPresentations.open.count == 1, "only the screen over it left")
    #expect(router.paths[0] == [AnyHashable("picker")])
    complete("chosen")
    #expect(await task.value == "chosen")
  }

  @Test func completeClosesWhatIsOverThePresentedScreen() async {
    let router = router()
    defer { BloomRouter.current = nil }
    router.push(AnyHashable("home"))
    let task = await presenting("picker")
    router.push(AnyHashable("detail"))
    complete("chosen")
    #expect(await task.value == "chosen")
    #expect(router.paths[0] == [AnyHashable("home")])
  }

  @Test func theSheetsDragDownAnswersNothing() async {
    let router = router(sheets: ["compose"])
    defer { BloomRouter.current = nil }
    let task = await presenting("compose")
    #expect(router.sheet == AnyHashable("compose"))
    // What the system sheet's binding writes when it is dragged down.
    router.sheet = nil
    #expect(await task.value == nil)
  }

  @Test func aSheetCompletes() async {
    let router = router(sheets: ["compose"])
    defer { BloomRouter.current = nil }
    let task = await presenting("compose")
    complete("sent")
    #expect(await task.value == "sent")
    #expect(router.sheet == nil)
  }

  @Test func aReplaceAnswersNothing() async {
    let router = router()
    defer { BloomRouter.current = nil }
    let task = await presenting("picker")
    router.replace(AnyHashable("other"))
    #expect(await task.value == nil)
  }

  @Test func completeWithNothingPresentedIsDismiss() {
    let router = router()
    defer { BloomRouter.current = nil }
    router.push(AnyHashable("detail"))
    complete("ignored")
    #expect(router.paths[0] == [])
  }

  @Test func canDismissIsBacksOwn() {
    let router = router(tabs: 2, sheets: ["compose"])
    defer { BloomRouter.current = nil }
    #expect(!canDismiss(), "the first tab's root: nowhere to go")
    router.selected = 1
    #expect(canDismiss(), "another tab: Back goes to the first")
    dismiss()
    #expect(router.selected == 0)
    router.push(AnyHashable("detail"))
    #expect(canDismiss())
    router.paths[0] = []
    router.push(AnyHashable("compose"))
    #expect(canDismiss())
    dismiss()
    #expect(!canDismiss())
  }

  @Test func theSwipeIsThePopOrTheScreensOwnBack() {
    #expect(bloomBackSwipe(depth: 1, ownBack: false, transitioning: false) == .none, "the root has no swipe")
    #expect(bloomBackSwipe(depth: 1, ownBack: true, transitioning: false) == .none, "the root leaves the edge to a drawer")
    #expect(bloomBackSwipe(depth: 2, ownBack: false, transitioning: false) == .pop)
    #expect(bloomBackSwipe(depth: 2, ownBack: true, transitioning: false) == .own)
    #expect(bloomBackSwipe(depth: 3, ownBack: false, transitioning: true) == .none)
    #expect(bloomBackSwipeCommits(translation: 140, velocity: 0, width: 390))
    #expect(!bloomBackSwipeCommits(translation: 100, velocity: 0, width: 390))
    #expect(bloomBackSwipeCommits(translation: 40, velocity: 900, width: 390))
    #expect(!bloomBackSwipeCommits(translation: -40, velocity: 900, width: 390))
  }
}
