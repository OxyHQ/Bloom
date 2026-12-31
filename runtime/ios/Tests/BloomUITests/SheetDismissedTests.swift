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

private extension NSView {
  var dialogProbe: NSView? {
    if identifier?.rawValue == "dismissed-probe" { return self }
    for child in subviews { if let probe = child.dialogProbe { return probe } }
    return nil
  }

  var dialogFrame: CGRect? {
    guard let scroll = dialogProbe?.enclosingScrollView else { return nil }
    return scroll.convert(scroll.bounds, to: nil)
  }

  func waitForPanel(_ condition: () -> Bool, sourceLocation: SourceLocation = #_sourceLocation) async throws {
    for _ in 0..<150 {
      layoutSubtreeIfNeeded()
      if condition() { return }
      try await Task.sleep(for: .milliseconds(20))
    }
    try #require(condition(), "Current dialog body \(String(describing: dialogFrame))", sourceLocation: sourceLocation)
  }
}

@MainActor private final class DismissedState: ObservableObject {
  @Published var open = false
  @Published var dialog = false
  @Published var attached = false
  @Published var width = 420.0
  @Published var dismissible = false
  var attachedBuilt = 0
  var attachedGone = 0
  var sheetGone = 0
  var dialogGone = 0
}

private struct DismissedFixture: View {
  @ObservedObject var state: DismissedState

  private func panel() -> some View {
    state.attachedBuilt += 1
    return Deferred(placeholder: { EmptyView() }) { DismissedProbe().frame(height: 100) }
  }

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
    .bloomDialog($state.attached, Dialog(AnyView(panel()))
      .bloomLabel("Account")
      .scrollable()
      .presentAt(.bottom, .with { $0.md = .center })
      .dismissOnBackdrop(state.dismissible)
      .onDismissed { state.attachedGone += 1 }
      .bloomPadding(.none)
      .bloomFrame(maxWidth: state.width))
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

  state.open = true
  try await host.waitForPanel { host.dialogProbe != nil }
  #expect(state.sheetGone == 0)
  state.open = false
  host.layoutSubtreeIfNeeded()
  // Asked to close, it is still leaving.
  #expect(state.sheetGone == 0)
  try await host.waitForPanel { state.sheetGone == 1 }
  #expect(host.dialogProbe == nil)
  try await Task.sleep(for: .milliseconds(400))
  #expect(state.sheetGone == 1)

  // Reopened before it has gone, it never went: nothing runs until it really leaves.
  state.open = true
  try await host.waitForPanel { host.dialogProbe != nil }
  state.open = false
  // Laid out leaving (as above), then reopened at once: a pause measured on the clock could outlast the
  // exit when the main thread is busy, and the sheet would have gone.
  host.layoutSubtreeIfNeeded()
  #expect(state.sheetGone == 1)
  state.open = true
  try await Task.sleep(for: .milliseconds(500))
  #expect(state.sheetGone == 1)
  state.open = false
  try await host.waitForPanel { state.sheetGone == 2 }

  // A Dialog's `.onDismissed` is its sheet's: after the exit, not when its binding turns false.
  state.dialog = true
  try await Task.sleep(for: .milliseconds(400))
  state.dialog = false
  host.layoutSubtreeIfNeeded()
  #expect(state.dialogGone == 0)
  try await host.waitForPanel { state.dialogGone == 1 }
  #expect(state.sheetGone == 2)

  // The attached form leaves the opener in place. Its deferred content is built only when presented.
  #expect(state.attachedBuilt == 0)
  state.attached = true
  try await host.waitForPanel { host.dialogProbe != nil }
  #expect(state.attachedBuilt > 0)
  state.attached = false
  host.layoutSubtreeIfNeeded()
  #expect(state.attachedGone == 0)
  try await host.waitForPanel { state.attachedGone == 1 }
  #expect(host.dialogProbe == nil)
  #expect(state.dialogGone == 1 && state.sheetGone == 2)
}

@Test @MainActor func aDialogKeepsItsOpeningPlacementButFitsTheCurrentWindowAndContent() async throws {
  _ = NSApplication.shared
  let state = DismissedState()
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1024, height: 780),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  let host = NSHostingView(rootView: DismissedFixture(state: state))
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }

  func centered(width: CGFloat) -> Bool {
    guard let box = host.dialogFrame else { return false }
    return abs(box.midY - 390) < 1 && abs(box.midX - host.bounds.midX) < 1 &&
      abs(box.width - width) < 1 && abs(box.height - 100) < 1
  }
  func tapBackdrop() throws {
    for kind in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
      let event = try #require(NSEvent.mouseEvent(with: kind, location: CGPoint(x: 12, y: 420), modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 0, clickCount: 1, pressure: kind == .leftMouseUp ? 0 : 1))
      window.sendEvent(event)
    }
  }

  host.layoutSubtreeIfNeeded()
  state.attached = true
  try await host.waitForPanel { centered(width: 420) }
  let original = try #require(host.dialogProbe)
  try tapBackdrop()
  // The account dialog grows to show the QR panel without dismissing or remounting.
  state.width = 880
  try await host.waitForPanel { centered(width: 880) }
  window.setContentSize(CGSize(width: 390, height: 780))
  try await host.waitForPanel { centered(width: 350) }
  #expect(host.dialogProbe === original)
  #expect(state.attachedGone == 0)
  state.attached = false
  try await host.waitForPanel { state.attachedGone == 1 && host.dialogFrame == nil }

  state.attached = true
  try await host.waitForPanel { abs((host.dialogFrame?.minY ?? 0) - BloomSheetMetrics.gap) < 1 }
  state.attached = false
  try await host.waitForPanel { state.attachedGone == 2 && host.dialogFrame == nil }

  window.setContentSize(CGSize(width: 768, height: 780))
  state.dismissible = true
  state.attached = true
  try await host.waitForPanel { centered(width: 728) }
  try tapBackdrop()
  try await host.waitForPanel { !state.attached && state.attachedGone == 3 && host.dialogFrame == nil }
}

@Test @MainActor func anInitiallyOpenCardCentresInsideTheSafeAreaAndScrollsTallContent() async throws {
  _ = NSApplication.shared
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1000, height: 800),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  let host = NSHostingView(rootView: SwiftUI.Color.black
    .bloomDialog(.constant(true), Dialog(DismissedProbe().frame(height: 1600))
      .presentAt(.center)
      .bloomFrame(width: 360.0)
      .bloomFrame(maxWidth: 420)
      .maxHeightRatio(0.5)
      .scrollable()
      .bloomPadding(.none)
      .detached(false))
    .bloomSheetHost()
    .safeAreaPadding(EdgeInsets(top: 32, leading: 60, bottom: 16, trailing: 20)))
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }

  try await host.waitForPanel {
    guard let frame = host.dialogFrame else { return false }
    return abs(frame.midX - 520) <= 1 && abs(frame.midY - 392) <= 1 &&
      abs(frame.width - 360) <= 1 && abs(frame.height - 400) <= 1
  }
  let scroll = try #require(host.dialogProbe?.enclosingScrollView)
  scroll.contentView.scroll(to: CGPoint(x: 0, y: 300))
  scroll.reflectScrolledClipView(scroll.contentView)
  #expect(scroll.contentView.bounds.origin.y > 299)
}
#endif
