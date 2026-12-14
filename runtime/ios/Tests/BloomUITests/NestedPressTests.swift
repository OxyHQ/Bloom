#if canImport(AppKit) && canImport(SwiftUI)
import AppKit
import SwiftUI
import Testing
@testable import BloomUI

/// The nested-press rule (`NestedPress.swift`): a press on a control inside a pressable row is the control's alone, busy or not. Search's
/// person row (Mention's `ProfileCard`: a list row that opens the profile, Follow in its trailing slot) opened the profile when Follow was
/// pressed while busy: a disabled SwiftUI Button let the tap fall through to the row's Button.
@MainActor private final class Presses {
  var events: [String] = []
}

@MainActor private func click(_ window: NSWindow, x: CGFloat, y: CGFloat = 30) throws {
  for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
    let event = try #require(NSEvent.mouseEvent(with: type, location: CGPoint(x: x, y: y),
      modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
      context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1))
    window.sendEvent(event)
    RunLoop.main.run(until: Date().addingTimeInterval(0.05))
  }
  RunLoop.main.run(until: Date().addingTimeInterval(0.1))
}

/// A 400 × 60 window showing `row`: its leading text at x 40, its trailing control at x 360.
@MainActor private func host<Row: View>(_ row: Row) -> NSWindow {
  _ = NSApplication.shared
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 400, height: 60),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  window.contentView = NSHostingView(rootView: row.frame(width: 400, height: 60))
  window.orderBack(nil)
  RunLoop.main.run(until: Date().addingTimeInterval(0.2))
  return window
}

@Test @MainActor func aControlInAListRowPressesAloneBusyOrNot() throws {
  for busy in [false, true] {
    let presses = Presses()
    let window = host(
      ListItem("Nate")
        .trailing(Button("Follow").loading(busy).bloomOnPress { presses.events.append("follow") }.frame(width: 80))
        .bloomOnPress { presses.events.append("row") })
    defer { window.close() }
    try click(window, x: 350)
    #expect(presses.events == (busy ? [] : ["follow"]), "busy: \(busy)")
    try click(window, x: 40)
    #expect(presses.events == (busy ? ["row"] : ["follow", "row"]), "busy: \(busy)")
  }
}

@Test @MainActor func aDisabledButtonInAPressableViewTakesTheTapAndTheViewDoesNotRun() throws {
  let presses = Presses()
  let window = host(
    SwiftUI.HStack {
      SwiftUI.Text("A post").frame(maxWidth: .infinity, alignment: .leading)
      Button("Like").bloomDisabled(true).bloomOnPress { presses.events.append("like") }.frame(width: 80)
    }
    .bloomOnPress { presses.events.append("post") })
  defer { window.close() }
  try click(window, x: 350)
  #expect(presses.events.isEmpty)
  try click(window, x: 40)
  #expect(presses.events == ["post"])
}

@Test @MainActor func aButtonInsideANavigationLinkRowIsTheButtonsAlone() throws {
  let presses = Presses()
  let window = host(
    NavigationLink("post") {
      SwiftUI.HStack {
        SwiftUI.Text("A post").frame(maxWidth: .infinity, alignment: .leading)
        Button("Like").bloomOnPress { presses.events.append("like") }.frame(width: 80)
      }
    })
  defer { window.close() }
  try click(window, x: 350)
  try click(window, x: 350)
  #expect(presses.events == ["like", "like"])
}
#endif
