#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI
#if os(macOS)
import AppKit
#endif

@Suite @MainActor struct ComposerStatesTests {
  struct Upload {
    var key: String
    var name: String
    var source: String?
  }

  @Test func aHostPreviewYieldsToPendingFilesWithoutEvaluatingBoth() {
    var evaluations = 0
    var removed: [String] = []
    func preview() -> SwiftUI.Text {
      evaluations += 1
      return SwiftUI.Text("Preview")
    }
    func tiles(_ files: [Upload]) -> ComposerTiles<Upload, SwiftUI.Text> {
      ComposerTiles(files, onRemove: { removed.append($0) }, id: \.key, name: \.name, source: { $0.source }) {
        preview()
      }
    }
    let file = Upload(key: "a1", name: "Bird", source: "bird.jpg")
    let pending = tiles([file])
    #expect(pending.preview == nil)
    #expect(evaluations == 0)
    #expect(pending.source(file) == "bird.jpg")
    pending.onRemove?(file[keyPath: pending.id])
    #expect(removed == ["a1"])
    let empty = tiles([])
    #expect(empty.preview != nil)
    #expect(evaluations == 1)
  }

  #if os(macOS)
  private func height(_ count: Int, adaptive: Bool = true, short: Bool) -> CGFloat {
    let rows = (0..<count).map { ComposerSuggestion(id: String($0), label: "Read later") }
    let panel = ComposerSuggestionRows(rows) { _, _ in }
      .environment(\.adaptiveControls, adaptive)
      .environment(\.bloomShortComposerPanel, short)
      .frame(width: 350)
      .fixedSize(horizontal: false, vertical: true)
    return NSHostingView(rootView: panel).fittingSize.height
  }

  @Test func onlyAShortAdaptivePanelUsesOneHorizontalRowOfPrompts() {
    let compact = height(3, short: true)
    #expect(compact >= 58 && compact < 100)
    #expect(height(3, short: false) >= 154)
    #expect(height(3, adaptive: false, short: true) >= 160)
    #expect(height(1, short: true) == height(1, short: false))
  }

  @Test func noSuggestionsLeaveNoSpaceInTheComposer() {
    #expect(height(0, short: true) == 0)
    #expect(height(0, short: false) == 0)
  }
  #endif
}
#endif
