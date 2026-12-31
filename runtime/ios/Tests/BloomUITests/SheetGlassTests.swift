#if canImport(AppKit) && canImport(SwiftUI)
import AppKit
import SwiftUI
import Testing
@testable import BloomUI

private struct ActionProbe: NSViewRepresentable {
  let name: String
  let run: @MainActor () -> Void
  final class Command: NSObject {
    let run: @MainActor () -> Void
    init(_ run: @escaping @MainActor () -> Void) { self.run = run }
    @MainActor @objc func press() { run() }
  }
  func makeCoordinator() -> Command { Command(run) }
  func makeNSView(context: Context) -> NSButton {
    let button = NSButton(title: name, target: context.coordinator, action: #selector(Command.press))
    button.identifier = .init(name)
    return button
  }
  func updateNSView(_ nsView: NSButton, context: Context) {}
}

@MainActor private final class Actions: ObservableObject {
  @Published var open = false
  var sends = 0
  var sourceSize = CGSize.zero
  var cardContentWidth: CGFloat = 0
}

private struct SourceSize: View {
  @Environment(\.sheetSourceAnchor) var anchor
  let actions: Actions
  var body: some View {
    GeometryReader { proxy in
      let size = anchor.map { proxy[$0].size } ?? .zero
      SwiftUI.Color.clear
        .onAppear { actions.sourceSize = size; actions.cardContentWidth = proxy.size.width }
        .onChange(of: size) { actions.sourceSize = $0 }
        .onChange(of: proxy.size.width) { actions.cardContentWidth = $0 }
    }.frame(height: 1)
  }
}

private struct GlassFixture: View {
  @Namespace var scope
  @ObservedObject var actions: Actions
  var body: some View {
    ActionProbe(name: "Ask Alia") { actions.open = true }
      .frame(width: 92, height: 36)
      .bloomGlassID("ask", scope)
      .bloomDetachedSheet(isPresented: $actions.open, detached: false,
        glassIdentity: .init("ask", in: scope), glassTransition: .matchedGeometry) {
        SwiftUI.VStack {
          ActionProbe(name: "Send") { actions.sends += 1 }
          ActionProbe(name: "Close") { actions.open = false }
          SourceSize(actions: actions)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
      .bloomSheetHost()
  }
}

@Test @MainActor func askAliaUsesTheButtonBoundsAndReopensWithItsActions() throws {
  _ = NSApplication.shared
  let actions = Actions()
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 780),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  let host = NSHostingView(rootView: GlassFixture(actions: actions))
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }

  func button(_ name: String, in view: NSView) -> NSButton? {
    if let button = view as? NSButton, button.identifier?.rawValue == name { return button }
    for child in view.subviews { if let match = button(name, in: child) { return match } }
    return nil
  }
  func wait(_ name: String, present: Bool = true) {
    for _ in 0..<120 {
      host.layoutSubtreeIfNeeded()
      if (button(name, in: host) != nil) == present { return }
      RunLoop.main.run(until: Date().addingTimeInterval(0.015))
    }
    #expect((button(name, in: host) != nil) == present)
  }
  wait("Ask Alia")
  for count in 1...2 {
    let opener = try #require(button("Ask Alia", in: host))
    #expect(button("Send", in: host) == nil)
    #expect(opener.sendAction(opener.action, to: opener.target))
    wait("Send")
    let send = try #require(button("Send", in: host))
    // The sheet is already interactive while the matched frame is travelling from the
    // 92-point trigger. Wait for the destination before checking its resting width.
    for _ in 0..<100 {
      host.layoutSubtreeIfNeeded()
      if actions.cardContentWidth > 300 { break }
      RunLoop.main.run(until: Date().addingTimeInterval(0.015))
    }
    #expect(actions.cardContentWidth > 300)
    #expect(actions.sourceSize.width.rounded() == 92 && actions.sourceSize.height.rounded() == 36)
    #expect(send.sendAction(send.action, to: send.target))
    #expect(actions.sends == count)
    let close = try #require(button("Close", in: host))
    #expect(close.sendAction(close.action, to: close.target))
    wait("Send", present: false)
  }
}
@MainActor private final class LitSources: ObservableObject {
  @Published var first = false
  @Published var second = false
  var mountedDecorations: Set<String> = []
}

private struct LitButtons: View {
  @Namespace private var scope
  @ObservedObject var state: LitSources

  func source(_ id: String, color: SwiftUI.Color, open: Binding<Bool>) -> some View {
    BloomUI.Button(id)
      .style(.glass)
      .decoration(color.frame(width: 76, height: 10).offset(y: -22)
        .onAppear { state.mountedDecorations.insert(id) }
        .onDisappear { state.mountedDecorations.remove(id) })
      .bloomOnPress { open.wrappedValue = true }
      .bloomGlassID(id, scope)
      .bloomDetachedSheet(isPresented: open, detached: false,
        glassIdentity: .init(id, in: scope), glassTransition: .matchedGeometry) {
        SwiftUI.Text(verbatim: id)
      }
  }

  var body: some View {
    SwiftUI.HStack(spacing: 35) {
      source("First", color: SwiftUI.Color(red: 1, green: 0, blue: 1), open: $state.first)
      source("Second", color: SwiftUI.Color(red: 0, green: 1, blue: 1), open: $state.second)
    }
    .padding(40)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background(SwiftUI.Color.black)
    // AppKit's cacheDisplay can return an empty bitmap for layer-backed SwiftUI buttons.
    // Rasterize the source row alone. The live sheet and its material stay outside the
    // group so the backdrop cannot flatten both decoration samples to the same colour.
    .drawingGroup()
    .bloomSheetHost()
  }
}

@Test @MainActor func matchedSheetHandsOffOnlyItsOwnPaint() throws {
  _ = NSApplication.shared
  let state = LitSources()
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 340, height: 450),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  let host = NSHostingView(rootView: LitButtons(state: state))
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }

  func snapshot() throws -> NSBitmapImageRep {
    host.layoutSubtreeIfNeeded()
    let bitmap = try #require(host.bitmapImageRepForCachingDisplay(in: host.bounds))
    host.cacheDisplay(in: host.bounds, to: bitmap)
    return bitmap
  }
  // Locate actual decoration pixels, independent of the host's display scale or fonts.
  // The painted text of the neighbouring controls stays outside these samples.
  func pixel(_ bitmap: NSBitmapImageRep, _ x: Int, _ y: Int) -> NSColor {
    bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) ?? .black
  }
  func marker(in bitmap: NSBitmapImageRep, magenta: Bool) -> (Int, Int)? {
    for y in stride(from: 2, to: bitmap.pixelsHigh / 4, by: 4) {
      for x in stride(from: 2, to: bitmap.pixelsWide, by: 4) {
        let c = pixel(bitmap, x, y)
        let on = magenta ? c.redComponent : c.greenComponent
        let off = magenta ? c.greenComponent : c.redComponent
        if min(on, c.blueComponent) - off > 0.36 { return (x, y) }
      }
    }
    return nil
  }
  var points: [(Int, Int)] = []
  let limit = Date().addingTimeInterval(2)
  repeat {
    RunLoop.main.run(until: Date().addingTimeInterval(0.018))
    let bitmap = try snapshot()
    if let first = marker(in: bitmap, magenta: true), let second = marker(in: bitmap, magenta: false) {
      points = [first, second]
    }
  } while points.isEmpty && Date() < limit
  try #require(points.count == 2)

  func lights() throws -> [Bool] {
    let bitmap = try snapshot()
    return points.enumerated().map { index, point in
      let c = pixel(bitmap, point.0, point.1)
      let on = index == 0 ? c.redComponent : c.greenComponent
      let off = index == 0 ? c.greenComponent : c.redComponent
      return min(on, c.blueComponent) - off > 0.035
    }
  }
  func awaitLights(_ expected: [Bool]) throws {
    let mounted = Set(zip(["First", "Second"], expected).filter { $0.1 }.map { $0.0 })
    let limit = Date().addingTimeInterval(2)
    repeat {
      RunLoop.main.run(until: Date().addingTimeInterval(0.018))
      if try lights() == expected, state.mountedDecorations == mounted { return }
    } while Date() < limit
    let observed = try lights()
    #expect(observed == expected)
    #expect(state.mountedDecorations == mounted)
  }
  state.first = true
  try awaitLights([false, true])
  state.second = true
  try awaitLights([false, false])
  state.first = false
  try awaitLights([true, false])
  state.second = false
  try awaitLights([true, true])
}
#endif
