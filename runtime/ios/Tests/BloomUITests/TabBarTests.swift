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
}
#endif
