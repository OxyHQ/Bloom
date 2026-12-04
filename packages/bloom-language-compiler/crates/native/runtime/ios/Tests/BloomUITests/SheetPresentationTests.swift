#if canImport(AppKit) && canImport(SwiftUI)
import AppKit
import SwiftUI
import Testing
@testable import BloomUI

/// The probe is an actual view in the native sheet hierarchy.
private struct SheetProbe: NSViewRepresentable {
  let name: String
  func makeNSView(context: Context) -> NSView {
    let view = NSView()
    view.identifier = NSUserInterfaceItemIdentifier(name)
    return view
  }
  func updateNSView(_ view: NSView, context: Context) {}
}

@MainActor private final class SheetState: ObservableObject {
  @Published var parent = false
  @Published var child = false
}

private struct SheetFixture: View {
  @ObservedObject var state: SheetState
  var body: some View {
    SwiftUI.Color.black.frame(width: 36, height: 36)
      .bloomDetachedSheet(isPresented: $state.parent) {
        SwiftUI.VStack {
          SheetProbe(name: "parent").frame(height: 30)
          SwiftUI.Button("Options") { state.child = true }
            .bloomDetachedSheet(isPresented: $state.child, material: .flat, detached: false, showDragIndicator: false, label: "Options") {
              SwiftUI.VStack {
                SheetProbe(name: "child").frame(height: 40)
                SwiftUI.Button("Done") { state.child = false }
              }
            }
        }
      }
      .bloomSheetHost()
  }
}

@Test @MainActor func nestedSheetsLeaveWithTheirControlsAndCanReopenDuringDismissal() async throws {
  _ = NSApplication.shared
  let state = SheetState()
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 780),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  let host = NSHostingView(rootView: SheetFixture(state: state))
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }

  func probe(_ name: String, in view: NSView) -> NSView? {
    if view.identifier?.rawValue == name { return view }
    for subview in view.subviews {
      if let match = probe(name, in: subview) { return match }
    }
    return nil
  }
  func wait(_ name: String, present: Bool) async throws {
    for _ in 0..<120 {
      host.layoutSubtreeIfNeeded()
      if (probe(name, in: host) != nil) == present { return }
      try await Task.sleep(for: .milliseconds(20))
    }
    #expect((probe(name, in: host) != nil) == present, "\(name) expected present=\(present)")
  }

  state.parent = true
  try await wait("parent", present: true)
  state.child = true
  try await wait("child", present: true)
  let nested = try #require(probe("child", in: host))
  let outer = try #require(probe("parent", in: host))
  #expect(outer.bounds.width > 250, "The small source presents over its scene.")
  #expect(nested.bounds.width > outer.bounds.width + 25, "The attached child uses the window width outside the detached parent and its small button.")
  state.child = false
  try await Task.sleep(for: .milliseconds(45))
  state.child = true
  try await Task.sleep(for: .milliseconds(700))
  try await wait("child", present: true)
  state.child = false
  try await wait("child", present: false)
  try await wait("parent", present: true)
  state.child = true
  try await wait("child", present: true)
  state.parent = false
  try await wait("child", present: false)
  try await wait("parent", present: false)
}
#endif
