#if canImport(AppKit) && canImport(SwiftUI)
import AppKit
import SwiftUI
import Testing
@testable import BloomUI

/// The probe is an actual view in the sheet's hierarchy, so its absence is the sheet gone from the window.
private struct DismissedProbe: NSViewRepresentable {
  func makeNSView(context: Context) -> NSView {
    let view = NSView()
    view.identifier = NSUserInterfaceItemIdentifier("dismissed-probe")
    return view
  }
  func updateNSView(_ view: NSView, context: Context) {}
}

@MainActor private final class DismissedState: ObservableObject {
  @Published var open = false
  @Published var dialog = false
  var sheetGone = 0
  var dialogGone = 0
}

private struct DismissedFixture: View {
  @ObservedObject var state: DismissedState
  var body: some View {
    SwiftUI.VStack {
      SwiftUI.Color.black.frame(width: 36, height: 36)
        .bloomDetachedSheet(isPresented: $state.open, onDismissed: { state.sheetGone += 1 }) {
          DismissedProbe().frame(height: 30)
        }
      Dialog(SwiftUI.Text("Gone for good"))
        .onDismissed { state.dialogGone += 1 }
        .presented($state.dialog)
    }
    .bloomSheetHost()
  }
}

@Test @MainActor func aSheetRunsOnDismissedOnceItHasGoneNotWhenItIsAskedToClose() async throws {
  _ = NSApplication.shared
  let state = DismissedState()
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 780),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  let host = NSHostingView(rootView: DismissedFixture(state: state))
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }

  func present(in view: NSView) -> Bool {
    if view.identifier?.rawValue == "dismissed-probe" { return true }
    return view.subviews.contains(where: present(in:))
  }
  func until(_ condition: () -> Bool) async throws {
    for _ in 0..<150 {
      host.layoutSubtreeIfNeeded()
      if condition() { return }
      try await Task.sleep(for: .milliseconds(20))
    }
    #expect(condition())
  }

  state.open = true
  try await until { present(in: host) }
  #expect(state.sheetGone == 0)
  state.open = false
  host.layoutSubtreeIfNeeded()
  // Asked to close, it is still leaving.
  #expect(state.sheetGone == 0)
  try await until { state.sheetGone == 1 }
  #expect(!present(in: host))
  try await Task.sleep(for: .milliseconds(400))
  #expect(state.sheetGone == 1)

  // Reopened before it has gone, it never went: nothing runs until it really leaves.
  state.open = true
  try await until { present(in: host) }
  state.open = false
  // Laid out leaving (as above), then reopened at once: a pause measured on the clock could outlast the
  // exit when the main thread is busy, and the sheet would have gone.
  host.layoutSubtreeIfNeeded()
  #expect(state.sheetGone == 1)
  state.open = true
  try await Task.sleep(for: .milliseconds(500))
  #expect(state.sheetGone == 1)
  state.open = false
  try await until { state.sheetGone == 2 }

  // A Dialog's `.onDismissed` is its sheet's: after the exit, not when its binding turns false.
  state.dialog = true
  try await Task.sleep(for: .milliseconds(400))
  state.dialog = false
  host.layoutSubtreeIfNeeded()
  #expect(state.dialogGone == 0)
  try await until { state.dialogGone == 1 }
  #expect(state.sheetGone == 2)
}
#endif
