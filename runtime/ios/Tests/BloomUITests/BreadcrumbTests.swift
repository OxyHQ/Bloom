#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI
#if canImport(AppKit)
import AppKit
#endif

@MainActor @Suite struct BreadcrumbTests {
  @Test func foldsTheEarliestAncestorsAndReservesRoomForTheCurrentPage() {
    #expect(BreadcrumbFit.hidden([], available: 300) == 0)
    #expect(BreadcrumbFit.hidden([140], available: 90) == 0)
    #expect(BreadcrumbFit.hidden([88, 108, 108, 108], available: 412) == 0)
    #expect(BreadcrumbFit.hidden([88, 108, 108, 108], available: 276) == 2)
    #expect(BreadcrumbFit.hidden([88, 108, 108, 108], available: 155) == 3)
    #expect(BreadcrumbFit.hidden([90, 120, 400], available: 320) == 1)
    #expect(BreadcrumbFit.hidden([44, 353], available: 180) == 0)
    #expect(BreadcrumbFit.hidden([44, 135.5], available: 180) == 0)
    #expect(BreadcrumbFit.hidden([44, 108, 108, 108], available: 180) == 3)
  }

  @Test func explicitPressTakesPrecedenceAndCurrentOrDisabledItemsDoNothing() {
    var count = 0
    let item = BreadcrumbItem("Home").link("/").icon(.home).bloomOnPress { count += 1 }
    item.active(true).activate()
    item.bloomDisabled().activate()
    #expect(count == 0)
    item.active(nil).activate()
    #expect(count == 1)
  }

  #if canImport(AppKit)
  @Test func trailKeepsTheNearestAncestorTappableAcrossWidthChanges() throws {
    _ = NSApplication.shared
    let state = BreadcrumbFixtureState()
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 500, height: 90),
      styleMask: [.borderless], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = NSHostingView(rootView: BreadcrumbFixture(state: state))
    window.orderBack(nil)
    defer { window.close() }
    func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.1)) }
    func tap(_ x: CGFloat) throws {
      settle()
      for kind in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
        let event = try #require(NSEvent.mouseEvent(with: kind, location: CGPoint(x: x, y: 45), modifierFlags: [],
          timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
          context: nil, eventNumber: 0, clickCount: 1, pressure: kind == .leftMouseUp ? 0 : 1))
        window.sendEvent(event)
      }
      settle()
    }
    try tap(50)
    #expect(state.actions == ["A"])
    state.width = 276
    try tap(95)
    #expect(state.actions == ["A", "C"])
    state.width = 500
    try tap(50)
    #expect(state.actions == ["A", "C", "A"])
    state.shortRoot = true
    state.width = 180
    try tap(28)
    #expect(state.actions.last == "X")
  }
  #endif
}

#if canImport(AppKit)
@MainActor private final class BreadcrumbFixtureState: ObservableObject {
  @Published var width: CGFloat = 500
  @Published var shortRoot = false
  var actions: [String] = []
}

private struct BreadcrumbFixture: View {
  @ObservedObject var state: BreadcrumbFixtureState
  var body: some View {
    Breadcrumb {
      if state.shortRoot {
        BreadcrumbItem("X").bloomOnPress { state.actions.append("X") }
        BreadcrumbItem("A long name for the most recently opened document").active(true)
      } else {
        ForEach(["A", "B", "C", "D"], id: \.self) { name in
          BreadcrumbItem(SwiftUI.Text(name).frame(width: 80))
            .active(name == "D")
            .bloomOnPress { state.actions.append(name) }
        }
      }
    }
    .collapses()
    .labels(overflow: "Ancestors")
    .separatorView(SwiftUI.Text("/").frame(width: 12))
    .frame(width: state.width, alignment: .leading)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}
#endif
#endif
