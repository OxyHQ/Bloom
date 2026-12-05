#if canImport(SwiftUI)
import Testing
import SwiftUI
@testable import BloomUI

@Test func glassFallbackCompositesTintOnTheCurrentTheme() {
  for scheme in [SwiftUI.ColorScheme.light, .dark] {
    let base = scheme == .light ? 1.0 : 0.0
    let palette = BloomPalette(scheme: scheme) { key in
      if key == "card" { return BloomRGBA(red: base, green: base, blue: base) }
      return BloomRGBA(red: 1, green: 0, blue: 0, alpha: 0.5)
    }
    let glass = BloomMaterial.glass(.regular, tint: .primary, opacity: 0.5)
    let color = glass.solidGlassColor(in: palette)
    #expect(color.alpha == 1)
    #expect(color.green == base * 0.75)
    #expect(color.red == 0.25 + base * 0.75)
    #expect(BloomMaterial.glass(.clear).solidGlassColor(in: palette) == palette.rgba(.card))
  }
}
#endif

#if canImport(AppKit) && canImport(SwiftUI)
import AppKit

private struct GlassLabelProbe: NSViewRepresentable {
  func makeNSView(context: Context) -> NSView {
    let view = NSView()
    view.identifier = .init("glass-label")
    return view
  }
  func updateNSView(_ view: NSView, context: Context) {}
}

@Test @MainActor func interactiveGlassKeepsItsAuthoredLabelWhileHeldAndFiresOnceOnRelease() throws {
  _ = NSApplication.shared
  var taps = 0
  var decorativeTaps = 0
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 240, height: 100),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  let host = NSHostingView(rootView: BloomUI.Button {
    SwiftUI.HStack {
      SwiftUI.Text("Ask Alia")
      GlassLabelProbe().frame(width: 12, height: 12)
    }
  }.style(.glass).bloomFrame(width: 96, height: 36)
   .decoration(SwiftUI.Color.pink.frame(width: 128, height: 48).onTapGesture { decorativeTaps += 1 })
   .bloomOnPress { taps += 1 }
   .frame(maxWidth: .infinity, maxHeight: .infinity))
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }
  func label(in view: NSView) -> NSView? {
    if view.identifier?.rawValue == "glass-label" { return view }
    for child in view.subviews { if let found = label(in: child) { return found } }
    return nil
  }
  RunLoop.main.run(until: Date().addingTimeInterval(0.2))
  let original = try #require(label(in: host))
  func send(_ type: NSEvent.EventType, x: CGFloat = 120) throws {
    let event = try #require(NSEvent.mouseEvent(with: type, location: CGPoint(x: x, y: 50),
      modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
      context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1))
    window.sendEvent(event)
  }
  // Eight points beyond the control and still inside its oversized decoration.
  try send(.leftMouseDown, x: 64)
  try send(.leftMouseUp, x: 64)
  #expect(taps == 0)
  #expect(decorativeTaps == 0)
  try send(.leftMouseDown)
  RunLoop.main.run(until: Date().addingTimeInterval(0.35))
  #expect(taps == 0)
  #expect(label(in: host) === original)
  try send(.leftMouseUp)
  RunLoop.main.run(until: Date().addingTimeInterval(0.2))
  #expect(taps == 1)
  #expect(decorativeTaps == 0)
  #expect(label(in: host) === original)
}
#endif
