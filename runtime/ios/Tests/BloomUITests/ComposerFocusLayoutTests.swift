#if os(macOS)
import AppKit
import SwiftUI
import Testing
@testable import BloomUI

@MainActor private final class MeasuredComposer: ObservableObject {
  @Published var draft = "sample"
  var height: CGFloat = 0
}

private struct FocusComposerScreen: SwiftUI.View {
  @ObservedObject var model: MeasuredComposer
  @State private var outside = ""

  var body: some SwiftUI.View {
    SwiftUI.VStack {
      PortableComposer(draft: $model.draft, layout: "pill", autoGrow: true, expandOnFocus: true,
                       maxLines: 3, placeholder: "Message", sendLabel: "Send", stopLabel: "Stop",
                       disabled: false, busy: false, onSubmit: { _ in }, onStop: nil,
                       accessoryLabel: "Tools", onAccessory: {}, microphoneLabel: "", onMicrophone: nil,
                       hasAttachments: false, leading: { EmptyView?.none }, modeControl: { EmptyView?.none },
                       compactModeControl: { EmptyView?.none }, trailing: { EmptyView?.none },
                       emptyAction: { EmptyView?.none }, above: { EmptyView?.none }, outside: { EmptyView?.none },
                       recordingRow: { EmptyView?.none })
        .background(GeometryReader { box in
          SwiftUI.Color.clear.onAppear { model.height = box.size.height }
            .onChange(of: box.size.height) { model.height = $0 }
        })
      SwiftUI.TextField("Outside", text: $outside)
    }.frame(width: 320)
  }
}

@Suite @MainActor struct ComposerFocusLayoutTests {
  @Test func theSameNativeFieldRemainsFirstResponderAsThePillReflows() throws {
    let app = NSApplication.shared
    let previous = app.keyWindow
    let model = MeasuredComposer()
    let host = NSHostingView(rootView: FocusComposerScreen(model: model))
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 360, height: 240),
                          styleMask: [.titled], backing: .buffered, defer: false)
    window.contentView = host
    window.makeKeyAndOrderFront(nil)
    defer { window.orderOut(nil); previous?.makeKey() }

    func settle() {
      RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.3))
      host.layoutSubtreeIfNeeded()
    }
    func fields(in view: NSView) -> [NSTextField] {
      (view as? NSTextField).map { [$0] } ?? view.subviews.flatMap(fields(in:))
    }
    settle()
    let inputs = fields(in: host)
    let field = try #require(inputs.first { $0.stringValue == model.draft })
    let outside = try #require(inputs.first { $0 !== field })
    #expect(window.makeFirstResponder(outside))
    settle()
    let compact = model.height
    #expect(window.makeFirstResponder(field))
    let editor = try #require(field.currentEditor() as? NSTextView)
    editor.setSelectedRange(NSRange(location: 1, length: 3))
    settle()
    #expect(model.height > compact + 8)
    #expect(field.currentEditor() === editor)
    #expect(window.firstResponder === editor)
    #expect(editor.selectedRange() == NSRange(location: 1, length: 3))
    #expect(window.makeFirstResponder(outside))
    settle()
    #expect(abs(model.height - compact) < 1)
  }
}

@Suite @MainActor struct FileDropTests {
  @Test func aSharedEditorCanSupplyAllItsWebActionsWithoutOpeningAPicker() {
    var events = 0
    let drop = FileDrop(onDrop: { _ in events += 1 }, onPaste: { _ in events += 1 },
                        onTargetChange: { _ in events += 1 }) { SwiftUI.Text("Draft") }
    #expect(drop.content == SwiftUI.Text("Draft"))
    #expect(drop.onTargetChange != nil && drop.onPaste != nil)
    #expect(events == 0)
    let simple = FileDrop(onDrop: { _ in }) { SwiftUI.Text("Draft") }
    #expect(simple.onTargetChange == nil)
  }
}
#endif
