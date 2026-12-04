#if canImport(AppKit) && canImport(SwiftUI)
import AppKit
import SwiftUI
import Testing
@testable import BloomUI

@Test @MainActor func locationReceivesOneActionForEachPhysicalPress() throws {
  _ = NSApplication.shared
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 320, height: 100),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  var events: [String] = []
  let target = SwiftUI.Text("Open location")
    .bloomFrame(width: .full, height: 100)
    .bloomOnPress { events.append("tap") }
    .bloomOnLongPress { events.append("hold") }
  let host = NSHostingView(rootView: target)
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }
  func spin(_ duration: TimeInterval) { RunLoop.main.run(until: Date().addingTimeInterval(duration)) }
  func send(_ type: NSEvent.EventType, x: CGFloat = 160) throws {
    let event = try #require(NSEvent.mouseEvent(with: type, location: CGPoint(x: x, y: 50),
      modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
      context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1))
    window.sendEvent(event)
  }
  spin(0.2)
  try send(.leftMouseDown)
  spin(0.9)
  #expect(events == ["hold"])
  try send(.leftMouseUp)
  spin(0.1)
  #expect(events == ["hold"])
  try send(.leftMouseDown)
  spin(0.05)
  try send(.leftMouseUp)
  spin(0.1)
  #expect(events == ["hold", "tap"])
  try send(.leftMouseDown)
  try send(.leftMouseDragged, x: 210)
  spin(0.65)
  try send(.leftMouseUp, x: 210)
  spin(0.1)
  #expect(events == ["hold", "tap"])
}
#endif
