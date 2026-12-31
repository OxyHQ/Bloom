#if canImport(AppKit) && !targetEnvironment(macCatalyst)
import AppKit
import SwiftUI
import Testing
@testable import BloomUI

@Suite(.serialized) @MainActor struct BottomToolbarSearchTests {
  private func height<V: View>(_ view: V) -> CGFloat {
    NSHostingView(rootView: view.frame(width: 320)).fittingSize.height
  }

  @Test func floatingToolbarOwnsTheRungForGroupedAndSingleActions() {
    let small = BloomUI.Button(Icon(.close)).iconOnly().size(.compact)
    let big = BloomUI.Button(Icon(.close)).iconOnly().size(.xl)
    let regular = CGFloat(BloomButtonGroupMetrics.height(.md))
    #expect(height(BottomToolbar { small }.presentation(.floating)) == regular)
    #expect(height(BottomToolbar { ToolbarGroup { big } }.presentation(.floating)) == regular)
    #expect(height(BottomToolbar { ButtonGroup { small; big }.size(.xl).separated() }.presentation(.floating)) == regular)
  }

  @Test func aFloatingSearchAndTheCompactComposerShareTheirPlateHeight() {
    let search = Search(.constant("")).placeholder("Search")
    let bottomToolbar = BottomToolbar { search }.presentation(.floating)
    let composer = PortableComposer(draft: .constant(""), layout: "pill", autoGrow: true,
      expandOnFocus: false, maxLines: 3, placeholder: "Message", sendLabel: "Send", stopLabel: "Stop",
      disabled: false, busy: false, onSubmit: { _ in }, onStop: nil, accessoryLabel: "", onAccessory: nil,
      microphoneLabel: "", onMicrophone: nil, hasAttachments: false, leading: { EmptyView?.none },
      modeControl: { EmptyView?.none }, compactModeControl: { EmptyView?.none }, trailing: { EmptyView?.none },
      emptyAction: { EmptyView?.none }, above: { EmptyView?.none }, outside: { EmptyView?.none },
      recordingRow: { EmptyView?.none })
    #expect(height(bottomToolbar) == 52)
    #expect(height(composer) == height(bottomToolbar))
    #expect(height(BottomToolbar { search }) < height(bottomToolbar))
    #expect(height(BottomToolbar { ToolbarGroup { search } }.presentation(.floating)) < height(bottomToolbar))
  }

  @Test func fieldsRespectTheirExplicitSizeAndInheritTheContainerSize() {
    let field = BloomUI.TextField(.constant(""), "Group")
    #expect(height(field) == 36)
    #expect(height(field.size(.sm)) == 32)
    #expect(height(field.size(.xl).bloomFont(.title2)) == 56)
    #expect(height(field.environment(\.bloomControlSize, .lg)) == 44)
    #expect(height(field.size(.xl).environment(\.bloomControlSize, .sm)) == 56)
    #expect(height(BloomUI.SecureField(.constant(""), "Password").size(.xl)) == 56)
  }

  @Test func enteringAQueryDoesNotResizeItsFieldOrToolbar() {
    let empty = Search(.constant(""))
    let filled = Search(.constant("Pier"))
    #expect(height(filled) == height(empty))
    #expect(height(filled.environment(\.bloomControlSize, .xl)) == 56)
    #expect(height(BottomToolbar { filled }.presentation(.floating))
      == height(BottomToolbar { empty }.presentation(.floating)))
    #expect(height(BottomToolbar { ToolbarGroup { filled } }.presentation(.floating))
      == height(BottomToolbar { ToolbarGroup { empty } }.presentation(.floating)))
  }

  @Test func aSearchClearsItsOwnBindingUnlessTheAppOverridesTheAction() {
    final class Model {
      var query = "Pier"
      var clears = 0
    }
    let model = Model()
    let query = Binding(get: { model.query }, set: { model.query = $0 })
    let field = Search(query)
    field.editable(false).clearQuery()
    #expect(model.query == "Pier")
    field.onClearText {
      model.clears += 1
      model.query = "Another"
    }.clearQuery()
    #expect(model.clears == 1)
    #expect(model.query == "Another")
    field.clearQuery()
    #expect(model.query.isEmpty)
  }

  @Test func cancellingTheFocusedFieldClearsTheBindingOnce() throws {
    final class Model: ObservableObject {
      @Published var query = "Example"
      @Published var editing = false
      var clears = 0
    }
    struct Panel: View {
      @ObservedObject var model: Model
      var body: some View {
        BottomToolbar {
          Search($model.query).placeholder("Find").focused($model.editing).onClearText {
            model.clears += 1
            model.query = ""
          }
        }.presentation(.floating)
      }
    }
    let model = Model()
    let before = NSApplication.shared.keyWindow
    let host = NSHostingView(rootView: Panel(model: model))
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 320, height: 60),
                          styleMask: [.titled], backing: .buffered, defer: false)
    window.contentView = host
    window.makeKeyAndOrderFront(nil)
    defer { window.orderOut(nil); before?.makeKey() }
    func settle() {
      RunLoop.main.run(until: Date().addingTimeInterval(0.16))
      host.layoutSubtreeIfNeeded()
    }
    func field(in view: NSView) -> NSTextField? {
      (view as? NSTextField) ?? view.subviews.lazy.compactMap { field(in: $0) }.first
    }
    settle()
    let editor = try #require(field(in: host))
    #expect(window.makeFirstResponder(editor))
    settle()
    #expect(model.editing)
    let point = host.convert(CGPoint(x: host.bounds.maxX - 22, y: host.bounds.midY), to: nil)
    for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
      let event = try #require(NSEvent.mouseEvent(with: type, location: point, modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 1, clickCount: 1, pressure: 1))
      window.sendEvent(event)
    }
    settle()
    #expect(model.query.isEmpty)
    #expect(model.clears == 1)
    #expect(!model.editing)
  }

}
#endif
