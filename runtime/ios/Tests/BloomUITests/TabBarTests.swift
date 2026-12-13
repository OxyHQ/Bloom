#if canImport(AppKit) && canImport(SwiftUI)
import AppKit
import Bloom
import SwiftUI
import Testing
@testable import BloomUI

@MainActor private final class TabStore: ObservableObject {
  @Published var selected = "alia"
  var receipts: [String] = []
}

@Suite @MainActor struct TabBarTests {
  @Test func scrubCommitsTheHoveredRouteOnlyOnRelease() throws {
    _ = NSApplication.shared
    let state = TabStore()
    struct Fixture: View {
      @ObservedObject var state: TabStore
      var body: some View {
        BloomUI.BottomBar(
          Bloom.Tab(route: "alia", title: "Alia", icon: "sparkling"),
          Bloom.Tab(route: "gemies", title: "Gemies", icon: "robot2"),
          Bloom.Tab(route: "notifications", title: "Notifications", icon: "notification3"))
          .selection(Binding(get: { state.selected }, set: { state.selected = $0; state.receipts.append($0) }))
          .style(.bare)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 390, height: 220),
      styleMask: [.borderless], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = NSHostingView(rootView: Fixture(state: state))
    window.orderBack(nil)
    defer { window.close() }
    func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
    func send(_ kind: NSEvent.EventType, at x: CGFloat) throws {
      let event = try #require(NSEvent.mouseEvent(with: kind, location: CGPoint(x: x, y: 110), modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 0, clickCount: 1, pressure: kind == .leftMouseUp ? 0 : 1))
      window.sendEvent(event)
      settle()
    }
    settle()
    try send(.leftMouseDown, at: 107)
    for x in stride(from: 107, through: 283, by: 8) { try send(.leftMouseDragged, at: CGFloat(x)) }
    #expect(state.receipts.isEmpty)
    try send(.leftMouseUp, at: 283)
    #expect(state.receipts == ["notifications"])
  }

  /// Where a tab's badge sits on its 21 glyph: the numbers Android's `badgeFrame` (`BadgePlacement.kt`, its JVM conformance) and the DOM's
  /// `.bl-glyph-badge` hold too. A dot, then a pill of 1, 2 and 3+ characters (digits 6, 12 and 17 wide), its leading round on the anchor
  /// 1.47 in from the glyph's top end, growing toward the end; each inside the 64 wide tab, open (62 high) and folded (44), so nothing clips it.
  @Test func aTabsBadgeSitsOnItsGlyphsTopEndAndInsideTheTab() {
    let P = GlyphBadgePlacement.self
    #expect(P.label(0) == nil)
    #expect(P.label(7) == "7")
    #expect(P.label(42) == "42")
    #expect(P.label(100) == "99+")
    #expect(P.label(12345) == "99+")
    func near(_ a: CGFloat, _ b: Double) -> Bool { abs(Double(a) - b) < 0.001 }
    let dot = P.frame(glyph: 21, textWidth: nil)
    #expect(near(dot.midX, 21 - 1.47) && near(dot.midY, 1.47) && near(dot.width, 6.5))
    let one = P.frame(glyph: 21, textWidth: 6)
    let two = P.frame(glyph: 21, textWidth: 12)
    let three = P.frame(glyph: 21, textWidth: 17)
    #expect(near(one.width, 16) && near(two.width, 20) && near(three.width, 25))
    #expect(near(one.minX + 8, 21 - 1.47) && near(one.midY, 1.47))
    #expect(one.minX == two.minX && two.minX == three.minX)
    let M = BloomTabBarMetrics.self
    for (height, minimized) in [(M.height, 0.0), (M.minimizedHeight, 1.0)] {
      let highlight = height - 2 * M.highlightInset - (minimized > 0 ? height - 2 * M.highlightInset - M.minimizedHighlightHeight : 0)
      // The cell is the highlight's height, centred in the tab; the glyph 9 (7 folded) below its top, centred across the 64 tab.
      let glyphTop = (height - highlight) / 2 + 9 - 2 * minimized
      let glyphLeft = (64 - M.iconSize) / 2
      for frame in [dot, one, two, three] {
        #expect(glyphTop + Double(frame.minY) >= 0)
        #expect(glyphLeft + Double(frame.maxX) <= 64)
      }
    }
  }

  /// A tab's badge reaches the bar: the stack's and the bar's `Tab` carries its marker into the tab item, and a screen reader hears it.
  @Test func aTabItemCarriesItsBadge() {
    let tab = Bloom.Tab(route: "activity", title: "Activity", icon: "notification3").badge(.count(120))
    let item = BloomTabItem(tab)
    #expect(item.badge == .count(120))
    #expect(GlyphBadgePlacement.announcement(.count(120)) == "99+ new")
    #expect(GlyphBadgePlacement.announcement(.dot) == "New activity")
    #expect(BloomTabItem(Bloom.Tab(route: "home", title: "Home", icon: "home5")).badge == nil)
  }
}
#endif
