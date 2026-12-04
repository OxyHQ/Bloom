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
#endif
