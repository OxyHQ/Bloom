#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI
#if canImport(AppKit) && !targetEnvironment(macCatalyst)
import AppKit
#endif

@MainActor @Test func doubleTapAcceptsBothClosuresAndRetainsThePressTarget() {
  var taps = 0
  var points: [CGPoint] = []
  let label = SwiftUI.Color.blue
  _ = label.bloomOnDoubleTap { taps += 1 }
  _ = label.bloomOnDoubleTap { point in points.append(CGPoint(x: point.x, y: point.y)) }
  let press = label.bloomOnPress { taps += 1 }
  let located = press.bloomOnDoubleTap { point in points.append(CGPoint(x: point.x, y: point.y)) }
  let plain = press.bloomOnDoubleTap { taps += 10 }
  located.double?((x: 7.5, y: 13.25))
  #expect(points == [CGPoint(x: 7.5, y: 13.25)])
  #expect(taps == 0)
  plain.double?((x: 12, y: 5))
  #expect(taps == 10)
  located.tap()
  #expect(taps == 11)
}

#if canImport(AppKit) && !targetEnvironment(macCatalyst)
@MainActor @Test func doubleTapUsesLocalCoordinatesAndNeverAlsoPresses() throws {
  _ = NSApplication.shared
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 320, height: 160),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  var points: [CGPoint] = []
  var presses = 0
  let content = SwiftUI.Color.blue
    .frame(width: 240, height: 100)
    .bloomOnPress { presses += 1 }
    .bloomOnDoubleTap { point in points.append(CGPoint(x: point.x, y: point.y)) }
    .padding(.horizontal, 40).padding(.vertical, 30)
  window.contentView = NSHostingView(rootView: content)
  window.orderBack(nil)
  defer { window.close() }
  func spin(_ seconds: TimeInterval) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }
  func click(_ count: Int, x: CGFloat, y: CGFloat = 60) throws {
    for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
      let event = try #require(NSEvent.mouseEvent(with: type, location: CGPoint(x: x, y: y),
        modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 0, clickCount: count, pressure: type == .leftMouseUp ? 0 : 1))
      window.sendEvent(event)
      spin(0.02)
    }
  }
  spin(0.15)
  try click(1, x: 91)
  try click(2, x: 92)
  spin(NSEvent.doubleClickInterval + 0.1)
  #expect(presses == 0)
  // AppKit window coordinates run up from the bottom. The field starts at (40, 30).
  #expect(points == [CGPoint(x: 52, y: 70)])
  try click(1, x: 105)
  spin(NSEvent.doubleClickInterval + 0.1)
  #expect(presses == 1)
  #expect(points.count == 1)

  let map = SwiftUI.Color.blue
    .frame(width: 240, height: 100)
    .bloomOnDoubleTap { point in points.append(CGPoint(x: point.x, y: point.y)) }
    .padding(.horizontal, 40).padding(.vertical, 30)
  window.contentView = NSHostingView(rootView: map)
  spin(0.15)
  try click(1, x: 130)
  try click(2, x: 131)
  spin(0.1)
  #expect(points.last == CGPoint(x: 91, y: 70))

  var refreshed = 0
  func checkPress<Label: SwiftUI.View>(_ label: Label) throws {
    presses = 0
    refreshed = 0
    window.contentView = NSHostingView(rootView: label.frame(width: 320, height: 160))
    spin(0.15)
    try click(1, x: 160, y: 80)
    try click(2, x: 161, y: 80)
    spin(NSEvent.doubleClickInterval + 0.1)
    #expect(presses == 0)
    #expect(refreshed == 1)
    try click(1, x: 160, y: 80)
    spin(NSEvent.doubleClickInterval + 0.1)
    #expect(presses == 1)
    #expect(refreshed == 1)
  }
  try checkPress(BloomUI.Text("Tap to refresh")
    .bloomOnPress { presses += 1 }
    .bloomOnDoubleTap { refreshed += 1 })
  try checkPress(SwiftUI.Color.blue.frame(width: 240, height: 100)
    .bloomOnDoubleTap { refreshed += 1 }
    .bloomLabel("Feed")
    .bloomOnPress { presses += 1 })
  try checkPress(SwiftUI.Color.blue.frame(width: 240, height: 100)
    .bloomOnPress { presses += 1 }
    .bloomOnDoubleTap { refreshed += 1 }
    .bloomLabel("Feed"))
}
#endif
#endif
