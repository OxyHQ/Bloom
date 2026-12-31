#if canImport(SwiftUI) && (os(iOS) || os(macOS) || os(visionOS))
import SwiftUI
import Testing
@testable import BloomUI
#if canImport(AppKit) && !targetEnvironment(macCatalyst)
import AppKit
#endif

@Suite(.serialized) @MainActor struct SearchCaretTests {
  @Test func clearingAQueryResetsTheCursorEvenAfterTheFieldLosesFocus() {
    final class Model {
      var query = "Pier"
      var offset = 3
    }
    let model = Model()
    let query = Binding(get: { model.query }, set: { model.query = $0 })
    let offset = Binding(get: { model.offset }, set: { model.offset = $0 })
    let search = Search(query).caret(offset)
    search.editable(false).clearQuery()
    #expect(model.offset == 3)
    search.onClearText { model.query = "All" }.clearQuery()
    #expect(model.query == "All")
    #expect(model.offset == 3)
    search.clearQuery()
    #expect(model.query.isEmpty)
    #expect(model.offset == 0)
  }

  @Test func offsetsUseUTF16WithoutCuttingComposedCharacters() {
    guard #available(iOS 18, macOS 15, visionOS 2, *) else { return }
    let text = "A👩🏽‍💻e\u{301}한"
    for (request, expected) in [(-1, 0), (0, 0), (1, 1), (2, 1), (5, 1), (8, 8), (9, 8), (10, 10), (80, 11), (Int.max, 11)] {
      let index = SearchCaretEditor.index(request, in: text)
      #expect(index.utf16Offset(in: text) == expected)
      #expect(SearchCaretEditor.end(.init(insertionPoint: index), in: text) == expected)
    }
  }

  @Test func reportsTheLastEndpointOfASelectionAndIgnoresStaleBounds() {
    guard #available(iOS 18, macOS 15, visionOS 2, *) else { return }
    let text = "一二三a🙂b"
    let a = text.startIndex..<text.index(after: text.startIndex)
    let b = text.index(text.endIndex, offsetBy: -2)..<text.index(before: text.endIndex)
    #expect(SearchCaretEditor.end(.init(range: a), in: text) == 1)
    #expect(SearchCaretEditor.end(.init(ranges: RangeSet([a, b])), in: text) == 6)
    #expect(SearchCaretEditor.end(.init(range: b), in: "x") == nil)
    #expect(SearchCaretEditor.end(nil, in: text) == nil)
  }

  #if canImport(AppKit) && !targetEnvironment(macCatalyst)
  @Test func editorPreservesSelectionAndRestoresTheCaretAcrossPanelChanges() throws {
    guard #available(macOS 15, *) else { return }
    final class Model: ObservableObject {
      @Published var query = "A🙂BC"
      @Published var offset = 3
      @Published var editing = true
      @Published var panel = false
      var mountedPanel: Bool?
    }
    struct Panel: View {
      @ObservedObject var model: Model
      var body: some View {
        let panel = model.panel
        Search($model.query).caret($model.offset).focused($model.editing)
          .onAppear { model.mountedPanel = panel }
          .id(panel)
      }
    }
    let model = Model()
    let previous = NSApplication.shared.keyWindow
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 320, height: 60),
                          styleMask: [.titled], backing: .buffered, defer: false)
    let host = NSHostingView(rootView: Panel(model: model))
    window.contentView = host
    window.makeKeyAndOrderFront(nil)
    defer { window.orderOut(nil); previous?.makeKey() }
    // AppKit briefly hands focus back to the window when SwiftUI replaces the
    // panel. Observe the replacement, not the outgoing field or a fixed delay.
    func settle(until ready: () -> Bool) {
      let deadline = Date().addingTimeInterval(3)
      repeat {
        host.layoutSubtreeIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.01))
      } while !ready() && Date() < deadline
    }
    func waitForEditor(at offset: Int) {
      settle {
        model.mountedPanel == model.panel &&
          (window.firstResponder as? NSTextView)?.selectedRange() == NSRange(location: offset, length: 0)
      }
      #expect(model.mountedPanel == model.panel)
    }
    waitForEditor(at: 3)
    let editor = try #require(window.firstResponder as? NSTextView)
    #expect(editor.selectedRange() == NSRange(location: 3, length: 0))
    editor.setSelectedRange(NSRange(location: 1, length: 3))
    settle { model.offset == 4 }
    #expect(model.offset == 4)
    #expect(editor.selectedRange() == NSRange(location: 1, length: 3))
    editor.insertText("漢", replacementRange: editor.selectedRange())
    settle { model.query == "A漢C" && model.offset == 2 }
    #expect(model.query == "A漢C")
    #expect(model.offset == 2)
    model.offset = 1
    waitForEditor(at: 1)
    #expect(editor.selectedRange() == NSRange(location: 1, length: 0))
    model.panel.toggle()
    waitForEditor(at: 1)
    let replacement = try #require(window.firstResponder as? NSTextView)
    #expect(replacement.selectedRange() == NSRange(location: 1, length: 0))
    #expect(model.editing)

    // A marked composition is still owned by the system's input method.
    let current = NSRange(location: NSNotFound, length: 0)
    replacement.setMarkedText("ka", selectedRange: NSRange(location: 2, length: 0), replacementRange: current)
    settle { replacement.hasMarkedText() }
    #expect(replacement.hasMarkedText())
    replacement.insertText("か", replacementRange: current)
    settle { !replacement.hasMarkedText() && model.offset == 2 && model.query == "Aか漢C" }
    #expect(!replacement.hasMarkedText())
    #expect(model.query == "Aか漢C")
    #expect(model.offset == 2)
    replacement.insertText(NSAttributedString(string: " 🙂"), replacementRange: current)
    settle { model.offset == 5 }
    #expect(model.query == "Aか 🙂漢C")
    #expect(replacement.selectedRange() == NSRange(location: 5, length: 0))
    #expect(model.offset == 5)

    model.query = ""
    settle { model.offset == 0 && replacement.string.isEmpty }
    #expect(model.offset == 0)
    #expect(replacement.selectedRange() == NSRange(location: 0, length: 0))
    model.editing = false
    settle { !(window.firstResponder is NSTextView) }
    model.query = "Cádiz"
    model.offset = 3
    settle { model.offset == 3 && !model.editing }
    #expect(!model.editing)
    model.editing = true
    waitForEditor(at: 3)
    let reopened = try #require(window.firstResponder as? NSTextView)
    #expect(reopened.selectedRange() == NSRange(location: 3, length: 0))

    model.offset = model.query.utf16.count
    waitForEditor(at: 5)
    model.panel.toggle()
    waitForEditor(at: 5)
    let atEnd = try #require(window.firstResponder as? NSTextView)
    #expect(atEnd.selectedRange() == NSRange(location: 5, length: 0))
    atEnd.insertText("!", replacementRange: current)
    settle { model.query == "Cádiz!" && model.offset == 6 }
    #expect(model.query == "Cádiz!")
    #expect(model.offset == 6)

    model.query = "🙂"
    model.offset = 0
    settle { atEnd.string == "🙂" && atEnd.selectedRange().location == 0 }
    #expect(atEnd.selectedRange() == NSRange(location: 0, length: 0))
    atEnd.insertText("東京", replacementRange: current)
    settle { model.query == "東京🙂" && model.offset == 2 }
    #expect(model.query == "東京🙂")
    #expect(model.offset == 2)
  }
  #endif
}
#endif
