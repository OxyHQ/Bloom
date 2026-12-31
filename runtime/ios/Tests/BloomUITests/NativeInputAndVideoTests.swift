import Testing
import Foundation
import SwiftUI
import Bloom
@testable import BloomUI

@Suite @MainActor struct NativeInputAndVideoTests {
  @Test func externalLabelPreservesPromptAndSearchType() {
    let original = Search(.constant("Hola")).placeholder("Buscar en Studio")
    let label: Search = original.bloomLabel("Busca por título").focused(.constant(true))
    #expect(original.spoken == nil)
    #expect(label.prompt == original.prompt)
    #expect(label.accessibleName == SwiftUI.Text(verbatim: "Busca por título"))
    #expect(original.accessibleName == original.accessiblePrompt)
    #expect(label.focusBinding?.wrappedValue == true)
  }

  @Test func stackAcceptsEitherAlignmentToken() {
    let stack = BloomUI.ZStack { SwiftUI.EmptyView() }
    let typed: Tokens.OverlayAlignment = .bottomLeading
    #expect(stack.alignment(typed).layerAlignment == .bottomLeading)
    #expect(stack.alignment(.topTrailing).layerAlignment == .topTrailing)
    #expect(stack.alignment(Tokens.Anchor.center).layerAlignment == .center)
  }

  @Test func packagedVideoNamesStayWithinTheBundle() throws {
    let path = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".bundle")
    try FileManager.default.createDirectory(at: path, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: path) }
    let file = path.appendingPathComponent("day.one.mp4")
    try Data().write(to: file)
    let bundle = try #require(Bundle(url: path))
    let local = try #require(BloomURL.parse("resource:/day.one.mp4"))
    #expect(PackedVideo.source(local, in: bundle) == file.absoluteString)
    for path in ["https://x.com/day.one.mp4", "resource://x.com/day.one.mp4", "resource:/a/day.one.mp4",
                 "resource:/missing.mp4", "resource:/day.one%2Fx.mp4", "resource:/Info.plist"] {
      let other = try #require(BloomURL.parse(path))
      #expect(PackedVideo.source(other, in: bundle) == other.absoluteString)
    }
  }
}
