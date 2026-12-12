#if os(macOS)
import SwiftUI
import AppKit
import Testing
@testable import BloomUI

@MainActor private final class PanelModel:ObservableObject {
  @Published var presented=false
  @Published var draft="same draft"
  weak var input:NSTextField?
  var position=CGRect.zero
}
private struct Input:NSViewRepresentable {
  let data:PanelModel
  func makeNSView(context:Context)->NSTextField {
    let input=NSTextField(string:data.draft)
    data.input=input
    return input
  }
  func updateNSView(_ input:NSTextField,context:Context) {}
}
private struct Foot:NSViewRepresentable {
  let model:PanelModel
  func makeNSView(context:Context)->NSView { Probe(model:model) }
  func updateNSView(_ v:NSView,context:Context) {}
  final class Probe:NSView {
    let model:PanelModel
    init(model:PanelModel) { self.model=model;super.init(frame:.zero) }
    required init?(coder:NSCoder) { nil }
    override func layout() { super.layout(); if window != nil { model.position=convert(bounds,to:nil) } }
    override func viewDidMoveToWindow() { super.viewDidMoveToWindow(); if window != nil {model.position=convert(bounds,to:nil)} }
  }
}
private struct Owner:View {
  @ObservedObject var model:PanelModel
  var body:some View {
    SwiftUI.VStack {
      Input(data:model).frame(width:220,height:38)
      KeyboardOverlay($model.presented) {
        Color.blue.frame(maxWidth:.infinity).frame(height:66).background(Foot(model:model))
      }
    }.frame(width:400,height:500).background(Color.white).bloomKeyboardOverlayHost()
  }
}
@Test @MainActor func keyboardPanelLeavesTheSameFieldFocusedWhenEscapeClosesIt() throws {
  let app = NSApplication.shared
  let model = PanelModel()
  let window = NSWindow(contentRect: NSRect(x: -5000, y: 100, width: 400, height: 500),
    styleMask: [.titled], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  window.contentView = NSHostingView(rootView: Owner(model: model))
  window.makeKeyAndOrderFront(nil)
  defer { window.orderOut(nil) }
  func until(_ predicate: () -> Bool) {
    let deadline = Date(timeIntervalSinceNow: 2)
    while !predicate(), Date() < deadline {
      RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.01))
      window.contentView?.layoutSubtreeIfNeeded()
    }
  }
  until { model.input?.window === window && (model.input?.bounds.width ?? 0) > 0 }
  let input = try #require(model.input)
  try #require(window.makeFirstResponder(input))
  input.selectText(nil)
  until { window.firstResponder is NSTextView }
  let fieldEditor = try #require(window.firstResponder as? NSTextView)
  let selection = NSRange(location: 2, length: 3)
  fieldEditor.setSelectedRange(selection)
  model.presented = true
  until { model.position.height == 66 }
  #expect(model.position == CGRect(x: 0, y: 0, width: 400, height: 66))
  #expect(window.firstResponder === fieldEditor)
  #expect(fieldEditor.selectedRange() == selection)

  let escape = try #require(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [],
    timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil,
    characters: "\u{1b}", charactersIgnoringModifiers: "\u{1b}", isARepeat: false, keyCode: 53))
  // Dispatched by the app, which hands it to the panel's local monitor and then the window, never posted:
  // `postEvent` wakes the event loop with CFRunLoopStop on the main run loop, and outside an app's event
  // loop that stop ends the test runner's own (Swift's async main returns from CFRunLoopRun and exits 0
  // with every test still running).
  app.sendEvent(escape)
  until { !model.presented }
  #expect(!model.presented)
  #expect(window.firstResponder === fieldEditor)
  #expect(input.stringValue == model.draft && fieldEditor.selectedRange() == selection)
}
#endif
