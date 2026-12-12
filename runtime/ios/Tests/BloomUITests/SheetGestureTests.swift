#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Test func nativeSheetDragFollowsTheHandleOrTheTopOfItsContent() {
  let viewport = CGSize(width: 390, height: 780)
  let landscape = CGSize(width: 780, height: 390)
  let down = CGSize(width: 3, height: 250)
  func drag(_ delta: CGSize, handle: Bool = false, atTop: Bool = true) -> SheetPan {
    var pan = SheetPan()
    pan.update(delta, viewport: viewport, fromHandle: handle, bodyAtTop: atTop)
    return pan
  }

  for pan in [drag(down, handle: true, atTop: false), drag(down)] {
    #expect(pan.offset(in: viewport) == down.height)
    #expect(pan.closes(down.height, velocity: 0, in: viewport))
    #expect(!pan.closes(down.height, velocity: -500, in: viewport))
    #expect(!pan.closes(20, velocity: 0, in: viewport))
    #expect(pan.offset(in: landscape) == 0)
    #expect(!pan.closes(down.height, velocity: 1000, in: landscape))
  }
  var list = drag(down, atTop: false)
  list.update(down, viewport: viewport, fromHandle: false, bodyAtTop: true)
  #expect(list.offset(in: viewport) == 0)
  #expect(!list.closes(down.height, velocity: 1500, in: viewport))
  #expect(drag(.init(width: 120, height: 10)).offset(in: viewport) == 0)
  #expect(drag(.init(width: 0, height: -30)).offset(in: viewport) == 0)
  #expect(drag(.init(width: 0, height: -30), handle: true).offset(in: viewport) == -9)
  // GestureState resets the entire value if the system interrupts the drag.
  #expect(SheetPan().offset(in: viewport) == 0)
}

@Test func nativeSheetCapsSizeAtTheSafeAreaAndInLargeWindows() {
  let size = CGSize(width: 390, height: 844)
  let attached = SheetBounds(viewport: size, top: 47, bottom: 34, maxWidth: 800, detached: false)
  let detached = SheetBounds(viewport: size, top: 47, bottom: 34, maxWidth: 800, detached: true)
  #expect(attached.side == 0 && attached.bottom == 0 && attached.height == 797)
  #expect(detached.side == 16 && detached.bottom == 50 && detached.height == 731)
  for detached in [true, false] {
    let large = SheetBounds(viewport: .init(width: 1200, height: 800), top: 24, bottom: 20, maxWidth: 800, detached: detached)
    #expect(large.side == 200 && large.height == 680)
  }
}
#endif

#if canImport(AppKit) && canImport(SwiftUI)
import AppKit

private struct TallSheetProbe: NSViewRepresentable {
  func makeNSView(context: Context) -> NSView {
    let view = NSView()
    view.identifier = NSUserInterfaceItemIdentifier("sheet-tall-content")
    return view
  }
  func updateNSView(_ view: NSView, context: Context) {}
}

@Test @MainActor func tallSheetContentRemainsScrollableAndCentredWhenTheWindowResizes() throws {
  _ = NSApplication.shared
  for detached in [false, true] {
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 800),
      styleMask: [.borderless], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    let host = NSHostingView(rootView: SwiftUI.Text("Ask Alia")
      .bloomDetachedSheet(isPresented: .constant(true), maxWidth: BloomSheetMetrics.panelMaxWidth, detached: detached) {
        TallSheetProbe().frame(height: 1600)
      }
      .bloomSheetHost())
    window.contentView = host
    window.orderBack(nil)
    defer { window.close() }

    func probe(in view: NSView) -> NSView? {
      if view.identifier?.rawValue == "sheet-tall-content" { return view }
      for child in view.subviews { if let match = probe(in: child) { return match } }
      return nil
    }
    for size in [CGSize(width: 1200, height: 800), CGSize(width: 390, height: 780), CGSize(width: 900, height: 390)] {
      window.setContentSize(size)
      let expected = SheetBounds(viewport: size, top: 0, bottom: 0, maxWidth: 800, detached: detached)
      let width = size.width - 2 * (expected.side + BloomSheetMetrics.padding)
      let height = expected.height - BloomSheetMetrics.grabber.strip
      // A Mac that always shows scroll bars (legacy scrollers, as the CI runner) gives the bar its own
      // column at the trailing edge: the content is that much narrower and sits that much to the left.
      func gutter(_ scroll: NSScrollView) -> CGFloat { scroll.bounds.width - scroll.contentSize.width }
      for _ in 0..<100 {
        host.layoutSubtreeIfNeeded()
        if let v = probe(in: host), let scroll = v.enclosingScrollView, abs(v.bounds.width - (width - gutter(scroll))) < 1,
            abs(scroll.bounds.height - height) < 1 { break }
        RunLoop.main.run(until: Date().addingTimeInterval(0.012))
      }
      let v = try #require(probe(in: host))
      let scroll = try #require(v.enclosingScrollView)
      let bar = gutter(scroll)
      #expect(abs(v.bounds.width - (width - bar)) <= 1)
      #expect(abs(v.convert(v.bounds, to: host).midX - (size.width - bar) / 2) <= 1)
      #expect(abs(scroll.bounds.height - height) <= 1)
      #expect(v.bounds.height == 1600)
      scroll.contentView.scroll(to: CGPoint(x: 0, y: 300))
      scroll.reflectScrolledClipView(scroll.contentView)
      #expect(scroll.contentView.bounds.origin.y >= 299)
    }
  }
}

@MainActor private final class DragFixtureState: ObservableObject { @Published var open = true }

@Test @MainActor func systemDragDismissesTheSheetFromTheHandleOrTopAndLeavesScrolledContentOpen() throws {
  _ = NSApplication.shared
  let state = DragFixtureState()
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 780),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  struct Fixture: View {
    @ObservedObject var state: DragFixtureState
    var body: some View {
      SwiftUI.Color.clear.bloomDetachedSheet(isPresented: $state.open, detached: false) {
        TallSheetProbe().frame(height: 1600)
      }.bloomSheetHost()
    }
  }
  let host = NSHostingView(rootView: Fixture(state: state))
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }
  func spin(_ seconds: Double) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }
  func probe(_ view: NSView) -> NSView? {
    if view.identifier?.rawValue == "sheet-tall-content" { return view }
    for subview in view.subviews { if let found = probe(subview) { return found } }
    return nil
  }
  func drag(_ origin: CGPoint, dy: CGFloat, interrupted: () -> Void = {}) throws {
    let coords = (0...12).map { CGPoint(x: origin.x, y: origin.y - dy * CGFloat($0) / 12) }
    for (index, point) in coords.enumerated() {
      let kind: NSEvent.EventType = index == 0 ? .leftMouseDown : (index + 1 == coords.count ? .leftMouseUp : .leftMouseDragged)
      let event = try #require(NSEvent.mouseEvent(with: kind, location: point, modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: index, clickCount: 1, pressure: kind == .leftMouseUp ? 0 : 1))
      window.sendEvent(event)
      if index == coords.count / 2 { interrupted() }
      spin(0.02)
    }
    spin(0.4)
  }
  func scroll() throws -> NSScrollView {
    spin(0.5)
    return try #require(probe(host)?.enclosingScrollView)
  }

  let content = try scroll()
  content.contentView.scroll(to: CGPoint(x: 0, y: 400))
  content.reflectScrolledClipView(content.contentView)
  spin(0.12)
  var contentFrame = content.convert(content.bounds, to: nil)
  try drag(CGPoint(x: contentFrame.midX, y: contentFrame.maxY - 100), dy: 240)
  #expect(state.open, "A drag inside scrolled content belongs to its scroll view")
  let handle = CGPoint(x: contentFrame.midX, y: contentFrame.maxY + 10)
  try drag(handle, dy: 35)
  #expect(state.open && abs(content.convert(content.bounds, to: nil).maxY - contentFrame.maxY) < 2)
  try drag(handle, dy: 240) { window.setContentSize(CGSize(width: 520, height: 640)) }
  #expect(state.open, "A resize cancels the original sheet drag")
  window.setContentSize(CGSize(width: 390, height: 780))
  spin(0.15)
  try drag(handle, dy: 240)
  try #require(!state.open, "The handle can dismiss even when the content is scrolled")
  state.open = true
  let reopened = try scroll()
  reopened.contentView.scroll(to: CGPoint(x: 0, y: 0))
  reopened.reflectScrolledClipView(reopened.contentView)
  spin(0.1)
  contentFrame = reopened.convert(reopened.bounds, to: nil)
  try drag(CGPoint(x: contentFrame.midX, y: contentFrame.maxY - 90), dy: 260)
  #expect(!state.open, "Downward dragging from the top of the content dismisses")
}
#endif
