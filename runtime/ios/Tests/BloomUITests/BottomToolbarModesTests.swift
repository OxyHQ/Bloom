// The bottom toolbar's modes (docs/toolbar-contract.md §10): which mode the stack's toolbar takes, the island's geometry in each, the
// reply pill's states, the companion slot, and how the page is sized under `.tabs` and `.docked`.
#if canImport(SwiftUI)
import Bloom
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct BottomToolbarModesTests {
  /// An iPhone in portrait: 390 wide, the home indicator's 34, four tabs.
  private func phone(_ kind: BottomToolbarKind, _ change: (inout BottomToolbarScene) -> Void = { _ in }) -> BottomToolbarLayout {
    var scene = BottomToolbarScene()
    scene.kind = kind
    scene.shown = kind
    scene.width = 390
    scene.homeIndicator = 34
    scene.keyboard = 34
    scene.tabCount = 4
    change(&scene)
    return BottomToolbarGeometry.layout(scene)
  }

  private func request(_ mode: BottomToolbarMode? = nil, ownBar: Bool = false, keepsTabs: Bool = false, covered: Bool = false,
                       depth: Int) -> BloomBottomToolbarRequest {
    var request = BloomBottomToolbarRequest(mode: mode, ownBar: ownBar, keepsTabs: keepsTabs, covered: covered)
    request.depth = depth
    return request
  }

  // ---- which mode

  @Test func aScreenThatSaysNothingIsTheTabs() {
    #expect(BottomToolbarGeometry.kind(for: BloomBottomToolbarRequest(), hasTabs: true) == .tabs)
    #expect(BottomToolbarGeometry.kind(for: BloomBottomToolbarRequest(mode: .docked), hasTabs: true) == .docked)
  }

  @Test func aPushedScreenThatSaysNothingKeepsTheTabsAndAFullScreenRouteSaysHidden() {
    // The tab's page under a post's detail pushed over it: the detail speaks, and says nothing.
    var value = request(depth: 0)
    BloomBottomToolbarKey.reduce(value: &value) { request(depth: 1) }
    #expect(BottomToolbarGeometry.kind(for: value, hasTabs: true) == .tabs)
    BloomBottomToolbarKey.reduce(value: &value) { request(.hidden, depth: 2) }
    #expect(BottomToolbarGeometry.kind(for: value, hasTabs: true) == .hidden)
  }

  @Test func theContentsSafeAreaAddsNothingWhereTheToolbarHoldsTheFoot() {
    // `.tabs`, `.docked`: the page ends at the bar's top edge, so a reel's caption is never padded twice.
    #expect(phone(.docked).pageInset > 0)
    #expect(BottomToolbarGeometry.contentFoot(device: 34, content: true, toolbarHoldsFoot: true) == 0)
    // No toolbar there (`.hidden`, a screen's own bar in the tabs' place): the device's inset, as `.safeAreaPadding(.bottom)` always.
    #expect(phone(.hidden).pageInset == 0)
    #expect(BottomToolbarGeometry.contentFoot(device: 34, content: true, toolbarHoldsFoot: false) == 34)
    #expect(BottomToolbarGeometry.contentFoot(device: 34, content: false, toolbarHoldsFoot: true) == 34)
  }

  @Test func searchsCloseIsTheScreensWhenItSaysOne() {
    var words = "bloom"
    var closed = 0
    // No `.onClose`: the words are cleared and the search is set aside.
    #expect(BottomToolbarGeometry.closeSearch(.search("Find", text: words, onText: { words = $0 })))
    #expect(words == "")
    // `.onClose`: the screen's own runs; Bloom clears nothing and sets nothing aside.
    words = "bloom"
    let own = BottomToolbarMode.search("Find", text: words, onText: { words = $0 }).onClose { closed += 1 }.onSubmit { _ in }
    #expect(!BottomToolbarGeometry.closeSearch(own))
    #expect(closed == 1)
    #expect(words == "bloom")
  }

  @Test func theToolbarsWordsAreBloomsFromTheCatalogs() {
    #expect(String.common(.expand) == "Expand")
    registerLocalizations("en", .object(["bloom.expand": .string("Open composer")]))
    defer { registerLocalizations("en", .object([:])) }
    #expect(String.common(.expand) == "Open composer")
  }

  @Test func aScreensOwnBarTakesTheTabsPlaceUnlessItKeepsThem() {
    #expect(BottomToolbarGeometry.kind(for: BloomBottomToolbarRequest(ownBar: true), hasTabs: true) == .hidden)
    #expect(BottomToolbarGeometry.kind(for: BloomBottomToolbarRequest(ownBar: true, keepsTabs: true), hasTabs: true) == .tabs)
  }

  @Test func aFullScreenPresentationHidesEveryMode() {
    let reply = BottomToolbarMode.reply("Reply", text: "", onText: { _ in })
    #expect(BottomToolbarGeometry.kind(for: BloomBottomToolbarRequest(mode: reply, covered: true), hasTabs: true) == .hidden)
    #expect(BottomToolbarGeometry.kind(for: BloomBottomToolbarRequest(covered: true), hasTabs: true) == .hidden)
  }

  @Test func searchClosedByItsCloseIsTheTabsAgain() {
    let search = BloomBottomToolbarRequest(mode: .search("Find", text: "", onText: { _ in }))
    #expect(BottomToolbarGeometry.kind(for: search, hasTabs: true) == .search)
    #expect(BottomToolbarGeometry.kind(for: search, hasTabs: true, searchClosed: true) == .tabs)
  }

  @Test func aStackWithoutTabsStillDrawsAFieldMode() {
    #expect(BottomToolbarGeometry.kind(for: BloomBottomToolbarRequest(), hasTabs: false) == .hidden)
    #expect(BottomToolbarGeometry.kind(for: BloomBottomToolbarRequest(mode: .docked), hasTabs: false) == .hidden)
    let reply = BloomBottomToolbarRequest(mode: .reply("Reply", text: "", onText: { _ in }))
    #expect(BottomToolbarGeometry.kind(for: reply, hasTabs: false) == .reply)
  }

  @Test func theScreenInFrontSpeaksAndAPresentationAnywhereCovers() {
    // Every screen of a stack publishes its request (the root under a pushed one too): the deepest wins.
    var value = request(.reply("Reply", text: "", onText: { _ in }), depth: 0)
    BloomBottomToolbarKey.reduce(value: &value) { request(depth: 1) }
    #expect(value.mode == nil)
    #expect(value.depth == 1)
    BloomBottomToolbarKey.reduce(value: &value) { request(.hidden, depth: 0) }
    #expect(value.mode == nil)
    // A presentation held up by a screen under the one in front still covers the toolbar.
    BloomBottomToolbarKey.reduce(value: &value) { request(covered: true, depth: 0) }
    #expect(value.covered)
    // Views of one screen: its mode and its own bar together.
    var screen = request(.docked, depth: 2)
    BloomBottomToolbarKey.reduce(value: &screen) { request(ownBar: true, keepsTabs: true, depth: 2) }
    #expect(screen.mode?.kind == .docked)
    #expect(screen.ownBar && screen.keepsTabs)
  }

  @Test func requestsAreEqualByWhatTheToolbarDraws() {
    let a = BloomBottomToolbarRequest(mode: .reply("Reply", text: "Hi", onText: { _ in }))
    let b = BloomBottomToolbarRequest(mode: .reply("Reply", text: "Hi", onText: { _ in }))
    let c = BloomBottomToolbarRequest(mode: .reply("Reply", text: "Hi!", onText: { _ in }))
    #expect(a == b)
    #expect(a != c)
    #expect(BloomBottomToolbarRequest(mode: .tabs) != BloomBottomToolbarRequest())
  }

  // ---- the tabs, folded and over the page

  @Test func theTabsIslandStandsAtTheHomeIndicatorAndThePageEndsWhereItStarts() {
    let open = phone(.tabs)
    #expect(open.islandWidth == 360)
    #expect(open.islandHeight == 62)
    #expect(open.corner == 31)
    #expect(open.bottom == 34)
    #expect(open.inset == 62)
    #expect(open.pageInset == 62)
    #expect(open.companion == .none)
    #expect(open.band)
  }

  @Test func foldingResizesThePageUnderTheTabsButNeverUnderDockedTabs() {
    let folded = phone(.tabs) { $0.minimized = 1 }
    #expect(folded.islandHeight == 44)
    #expect(folded.islandWidth == 360 - 68)
    #expect(folded.pageInset == 44)
    // Docked: a scroll that would fold the tabs leaves them open, so the page is the room above the resting bar, whatever the scroll.
    let docked = phone(.docked)
    let dockedScrolled = phone(.docked) { $0.minimized = 1 }
    #expect(docked.pageInset == phone(.tabs).pageInset)
    #expect(dockedScrolled.pageInset == docked.pageInset)
    #expect(dockedScrolled.islandHeight == docked.islandHeight)
    #expect(docked.pageInset == docked.inset)
    #expect(docked.band)
    var scene = BottomToolbarScene()
    scene.kind = .docked
    scene.minimized = 1
    #expect(BottomToolbarGeometry.minimized(scene) == 0)
  }

  @Test func withoutAHomeIndicatorTheTabsStand16Up() {
    let layout = phone(.tabs) { $0.homeIndicator = 0; $0.keyboard = 0 }
    #expect(layout.bottom == 16)
    #expect(layout.inset == 78)
    #expect(phone(.tabs) { $0.bare = true }.bottom == 40)
  }

  @Test func theKeyboardOfAPageFieldCoversTheTabsWhichGiveTheirRoomBack() {
    let layout = phone(.tabs) { $0.keyboard = 336 }
    #expect(layout.bottom == 34)
    #expect(layout.inset == 0)
  }

  @Test func hiddenSlidesTheToolbarBelowTheFootAndGivesThePageItsFoot() {
    let layout = phone(.hidden) { $0.shown = .tabs }
    #expect(layout.drop == 34 + 62)
    #expect(layout.opacity == 0)
    #expect(layout.inset == 0)
    #expect(layout.pageInset == 0)
    // The island slides away as it was.
    #expect(layout.islandWidth == 360)
  }

  // ---- the companion slot

  @Test func searchBesideTheTabsIsAsTallAsTheIslandAndFoldsWithIt() {
    let open = phone(.tabs) { $0.tabsCompanion = .search }
    #expect(open.companion == .search)
    #expect(open.companionSide == 62)
    // The sides' 12 each, search's 62 and the gap's 8 off the window: the island takes what is left.
    #expect(open.islandWidth == 390 - 24 - 70)
    let folded = phone(.tabs) { $0.tabsCompanion = .search; $0.minimized = 1 }
    #expect(folded.companionSide == 44)
    #expect(folded.companionPresence == 1)
  }

  @Test func theFABFoldsAwayGivingBackItsRoomAndTheGap() {
    let open = phone(.tabs) { $0.tabsCompanion = .action; $0.actionWidth = 56 }
    #expect(open.companionPresence == 1)
    #expect(open.islandWidth == 390 - 24 - 64)
    let folded = phone(.tabs) { $0.tabsCompanion = .action; $0.actionWidth = 56; $0.minimized = 1 }
    #expect(folded.companionPresence == 0)
    #expect(folded.islandWidth == BloomTabBarMetrics.islandWidth(available: 366, count: 4, minimized: 1, bare: false))
  }

  @Test func searchModeIsAFieldWithItsClose() {
    let layout = phone(.search)
    #expect(layout.companion == .close)
    #expect(layout.companionSide == 48)
    #expect(layout.islandHeight == 48)
    #expect(layout.corner == 24)
    #expect(layout.islandWidth == 390 - 24 - 56)
    #expect(layout.pageInset == layout.inset)
  }

  @Test func aFocusedSearchRidesTheKeyboardAndThePageEndsAboveIt() {
    let layout = phone(.search) { $0.focused = true; $0.keyboard = 336 }
    #expect(layout.bottom == 348)
    #expect(layout.inset == 12 + 48)
    #expect(!layout.pageIgnoresKeyboard)
  }

  // ---- the reply

  @Test func replyKeepsTheNavigationAndGivesSendItsOwnRow() throws {
    var scene = BottomToolbarScene()
    scene.kind = .reply
    scene.shown = .reply
    scene.tabCount = 4
    scene.tabsCompanion = .action
    scene.actionWidth = 56
    scene.hasWords = true
    let rail = BottomToolbarGeometry.layout(scene)
    let composer = try #require(scene.composer)
    #expect(scene.islandKind == .tabs)
    #expect(rail.companion == .action)
    #expect(rail.islandWidth == phone(.tabs) { $0.tabsCompanion = .action; $0.actionWidth = 56 }.islandWidth)
    #expect(composer.islandKind == .reply)
    #expect(composer.composer == nil)
    #expect(BottomToolbarGeometry.layout(composer).companion == .send)
  }

  @Test func replyAndTabsFoldAndHideTogetherIncludingAdditionalLines() {
    let resting = phone(.reply)
    #expect(resting.bottom == phone(.tabs).bottom)
    #expect(resting.pageInset == 62 + 8 + 48)
    let folded = phone(.reply) { $0.minimized = 1 }
    #expect(folded.pageInset == 44 + 8 + 48)
    #expect(resting.bandHeight - folded.bandHeight == 18)
    let taller = phone(.reply) { $0.minimized = 1; $0.replyHeight = 92 }
    #expect(taller.pageInset == 44 + 8 + 92)
    #expect(taller.bandHeight - folded.bandHeight == 44)
    let hidden = phone(.hidden) { $0.shown = .reply; $0.replyHeight = 92 }
    #expect(hidden.drop == 34 + 62 + 8 + 92)
    #expect(hidden.pageInset == 0)
  }

  @Test func anAccessoryShownFromAnywhereRidesAboveTheIslandAndThePageKeepsItsRoom() {
    // `BottomAccessory.show(id, view)` (a call minimised): its capsule over the tabs, 8 above them, its room the page's too.
    let tabs = phone(.tabs)
    let pill = phone(.tabs) { $0.accessoryHeight = 52 }
    #expect(pill.pageInset == tabs.pageInset + 52 + 8)
    #expect(pill.bottom == tabs.bottom)
    // Hidden with the toolbar: no room, and it slides away with it.
    let hidden = phone(.hidden) { $0.shown = .tabs; $0.accessoryHeight = 52 }
    #expect(hidden.pageInset == 0)
    #expect(hidden.drop == phone(.hidden) { $0.shown = .tabs }.drop + 52 + 8)
    // Shown and hidden from anywhere: the one in front is the last shown, a hidden one gives the one before it back.
    let channel = BloomShellAccessories()
    channel.show("music", AnyView(Text("Song")))
    channel.show("call", AnyView(Text("Call")))
    #expect(channel.shown.map(\.id) == ["music", "call"])
    channel.show("music", AnyView(Text("Next song")))
    #expect(channel.shown.map(\.id) == ["music", "call"])
    channel.hide("call")
    #expect(channel.shown.map(\.id) == ["music"])
    channel.hide("music")
    #expect(channel.front == nil)
  }

  @Test func focusedReplyLiftsBothRowsWithoutReflowingThePage() {
    let focused = phone(.reply) { $0.focused = true; $0.keyboard = 336 }
    #expect(focused.bottom == 336 + 12)
    #expect(focused.islandHeight == phone(.tabs).islandHeight)
    #expect(focused.pageInset == phone(.reply).pageInset)
    #expect(focused.pageIgnoresKeyboard)
  }

  @Test func theReplyAtRestIsA48PillEightInAndTwentyTwoUp() {
    let layout = phone(.reply) { $0.tabCount = 0 }
    #expect(layout.side == 8)
    #expect(layout.islandWidth == 374)
    #expect(layout.islandHeight == 48)
    #expect(layout.corner == 24)
    #expect(layout.bottom == 34 + 22)
    #expect(layout.companion == .none)
    #expect(layout.inset == 22 + 48)
    #expect(layout.band)
  }

  @Test func wordsBringSendIntoTheCompanionSlot() {
    let layout = phone(.reply) { $0.tabCount = 0; $0.hasWords = true }
    #expect(layout.companion == .send)
    #expect(layout.companionSide == 48)
    #expect(layout.islandWidth == 374 - 56)
  }

  @Test func aFocusedReplyRidesTheKeyboardAndThePageDoesNotReflow() {
    let rest = phone(.reply) { $0.tabCount = 0 }
    let focused = phone(.reply) { $0.tabCount = 0; $0.focused = true; $0.keyboard = 336 }
    #expect(focused.bottom == 336 + 12)
    #expect(focused.islandHeight == rest.islandHeight)
    #expect(focused.inset == rest.inset)
    #expect(focused.pageInset == rest.pageInset)
    #expect(focused.pageIgnoresKeyboard)
    // The band behind the toolbar goes: the pill floats over the page.
    #expect(!focused.band)
  }

  @Test func theReplyPillsStates() {
    let rest = BottomToolbarReplyState(focused: false, words: "", hasPicture: true, actions: 2, expands: true)
    #expect(rest.showsAvatar && rest.showsActions && rest.showsExpand && !rest.showsSend)
    let focused = BottomToolbarReplyState(focused: true, words: "", hasPicture: true, actions: 2, expands: true)
    #expect(!focused.showsAvatar && focused.showsActions && !focused.showsSend)
    let words = BottomToolbarReplyState(focused: true, words: "Nice", hasPicture: true, actions: 2, expands: true)
    #expect(!words.showsAvatar && !words.showsActions && words.showsExpand && words.showsSend)
    let spaces = BottomToolbarReplyState(focused: true, words: "  \n", hasPicture: true, actions: 2, expands: true)
    #expect(!spaces.showsSend && spaces.showsActions)
    let noPicture = BottomToolbarReplyState(focused: false, words: "", hasPicture: false, actions: 0, expands: false)
    #expect(!noPicture.showsAvatar && !noPicture.showsActions && !noPicture.showsExpand)
  }

  @Test func theModeBuildersKeepWhatTheyWereGiven() {
    var said: [String] = []
    let mode = BottomToolbarMode.reply("Reply to @nate", text: "Hi", onText: { said.append($0) })
      .avatar(DestinationAvatar(url: nil, name: "Nate"))
      .action("image", "Gallery") {}
      .action("gif", "GIF") {}
      .onExpand { said.append("expand " + $0) }
      .onSubmit { said.append("send " + $0) }
      .sending(true)
    #expect(mode.kind == .reply)
    #expect(mode.prompt == "Reply to @nate")
    #expect(mode.picture?.name == "Nate")
    #expect(mode.actions.map(\.label) == ["Gallery", "GIF"])
    #expect(mode.busy)
    mode.onText?("Hey")
    mode.expand?(mode.text)
    mode.submit?(mode.text)
    #expect(said == ["Hey", "expand Hi", "send Hi"])
  }

  // ---- the host

  #if canImport(AppKit)
  /// Whether a screen's own bar is drawn, in a window, for `screen`, once the window has settled.
  private final class BarSeen { var bar = false }

  private func barShown<Screen: View>(_ screen: (AnyView) -> Screen) -> Bool {
    let seen = BarSeen()
    let bar = AnyView(SwiftUI.Color.clear.frame(width: 10, height: 10).onAppear { seen.bar = true }.onDisappear { seen.bar = false })
    let host = NSHostingView(rootView: screen(bar).frame(width: 390, height: 600))
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.titled], backing: .buffered,
                          defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = host
    window.orderBack(nil)
    defer { window.close() }
    RunLoop.main.run(until: Date().addingTimeInterval(0.3))
    host.layoutSubtreeIfNeeded()
    return seen.bar
  }

  @Test func aShellsLayerStepsAsideWhileTheScreenInFrontIsFullScreen() {
    let channel = BloomFullScreenChannel.shared
    defer { channel.asksNone = false }
    channel.asksNone = false
    #expect(barShown { corner in SwiftUI.Text("page").overlay(alignment: .bottomTrailing) { corner.bloomStepsAsideForFullScreen() } })
    channel.asksNone = true
    #expect(!barShown { corner in SwiftUI.Text("page").overlay(alignment: .bottomTrailing) { corner.bloomStepsAsideForFullScreen() } })
  }

  @Test func theStacksToolbarTellsTheShellAFullScreenRouteIsInFront() {
    final class Mode: ObservableObject { @Published var full = false }
    struct Fixture: View {
      @ObservedObject var mode: Mode
      @State var selection = 0
      var body: some View {
        BottomToolbarHost(
          items: [BloomTabItem("Home", glyph: .home)], selection: $selection, action: nil,
          pages: SwiftUI.Text("Page").bloomBottomToolbar(mode.full ? .hidden : .tabs))
      }
    }
    let channel = BloomFullScreenChannel.shared
    defer { channel.asksNone = false }
    let mode = Mode()
    let host = NSHostingView(rootView: Fixture(mode: mode))
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.titled], backing: .buffered,
                          defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = host
    window.orderBack(nil)
    defer { window.close() }
    RunLoop.main.run(until: Date().addingTimeInterval(0.3))
    #expect(!channel.asksNone)
    mode.full = true
    RunLoop.main.run(until: Date().addingTimeInterval(0.3))
    #expect(channel.asksNone)
  }

  @Test func aScreensOwnBarStepsAsideForAHiddenRouteInsideItNeverForItsOwn() {
    // A compose screen's `.bottomToolbar(.hidden)` beside its Publish row (the compiler writes the mode outside the bar, whatever the order
    // in the source): the Publish row stays.
    #expect(barShown { bar in
      SwiftUI.Text("compose").bloomScreenBottomToolbar(placement: .inset, keyboard: .visible) { bar }.bloomBottomToolbar(.hidden)
    })
    // An app's foot bar around a full-screen route: the route inside declares `.hidden`, and the foot bar steps aside.
    #expect(!barShown { bar in
      SwiftUI.Text("composer").bloomBottomToolbar(.hidden).bloomScreenBottomToolbar(placement: .inset, keyboard: .visible) { bar }
    })
    // A route inside that keeps the tabs: the foot bar stays.
    #expect(barShown { bar in
      SwiftUI.Text("post").bloomBottomToolbar(.tabs).bloomScreenBottomToolbar(placement: .inset, keyboard: .visible) { bar }
    })
  }

  @Test func theIslandFollowsTheScreensThemeWithoutAModeChange() {
    final class Model: ObservableObject {
      @Published var dark = false
      var drawn: SwiftUI.ColorScheme?
    }
    struct Probe: View {
      let model: Model
      @Environment(\.bloomPalette) private var palette
      var body: some View {
        SwiftUI.Text("action").onChange(of: palette.scheme, initial: true) { _, value in model.drawn = value }
      }
    }
    struct Fixture: View {
      @ObservedObject var model: Model
      var body: some View {
        BottomToolbarHost(
          items: [BloomTabItem("Home", glyph: .home)], selection: .constant(0), action: AnyView(Probe(model: model)),
          pages: SwiftUI.Text("Page").frame(maxWidth: .infinity, maxHeight: .infinity)
            .bloomTopToolbar(TopToolbar("Watch"))
            .bloomColorScope(scheme: model.dark ? .dark : .light))
      }
    }
    let model = Model()
    let host = NSHostingView(rootView: Fixture(model: model))
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.titled], backing: .buffered,
                          defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = host
    window.orderBack(nil)
    defer { window.close() }
    for dark in [false, true, false] {
      model.dark = dark
      RunLoop.main.run(until: Date().addingTimeInterval(0.15))
      host.layoutSubtreeIfNeeded()
      #expect(model.drawn == (dark ? .dark : .light), "Expected dark=\(dark), drew \(String(describing: model.drawn))")
    }
  }

  @Test func theScreensModeReachesTheStacksIsland() throws {
    final class Words: ObservableObject { @Published var text = "" }
    struct Fixture: View {
      @ObservedObject var words: Words
      @State var selection = 0
      var body: some View {
        BottomToolbarHost(
          items: [BloomTabItem("Home", glyph: .home), BloomTabItem("Search", glyph: .search)],
          selection: $selection, action: nil,
          pages: SwiftUI.Text("Page").frame(maxWidth: .infinity, maxHeight: .infinity)
            .bloomBottomToolbar(.search("Find posts", text: words.text, onText: { words.text = $0 })))
      }
    }
    let words = Words()
    let host = NSHostingView(rootView: Fixture(words: words))
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 390, height: 600), styleMask: [.titled], backing: .buffered,
                          defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = host
    window.orderBack(nil)
    defer { window.close() }
    RunLoop.main.run(until: Date().addingTimeInterval(0.4))
    host.layoutSubtreeIfNeeded()
    func field(in view: NSView) -> NSTextField? {
      if let field = view as? NSTextField, field.isEditable { return field }
      return view.subviews.lazy.compactMap { field(in: $0) }.first
    }
    let found = try #require(field(in: host))
    #expect(found.placeholderString == "Find posts" || found.placeholderAttributedString?.string == "Find posts")
  }
  #endif
}
#endif
