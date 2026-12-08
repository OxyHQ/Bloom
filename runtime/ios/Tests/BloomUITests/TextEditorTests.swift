#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

#if os(macOS)
import AppKit
#elseif canImport(UIKit)
import UIKit
#endif

@Suite @MainActor struct TextEditorTests {
  private func height(_ value: String, rows: Int = 1, limit: Int?, grows: Bool) -> CGFloat {
    let editor = BloomUI.TextEditor(.constant(value), "Message").rows(rows).placeholder("Draft")
    let field = (grows ? editor.autoResize(limit) : editor).frame(width: 180).fixedSize(horizontal: false, vertical: true)
    #if os(macOS)
    _ = NSApplication.shared
    return NSHostingView(rootView: field).fittingSize.height
    #else
    return UIHostingController(rootView: field).sizeThatFits(in: .init(width: 180, height: 1000)).height
    #endif
  }

  @Test func theNativeEditorSizesOnlyTheViewport() {
    let one = height("First", limit: 1, grows: true)
    let three = "First\nSecond\nThird"
    let four = three + "\nFourth"
    #expect(one > 0)
    #expect(height(four, limit: 0, grows: true) == one)
    #expect(height(four, limit: nil, grows: false) == one)
    let capped = height(three, limit: 3, grows: true)
    #expect(capped > one * 2)
    #expect(height(four, limit: 3, grows: true) == capped)
    #expect(height(String(repeating: "a word ", count: 70), limit: 3, grows: true) == capped)
    #expect(height(four, limit: nil, grows: true) > capped)
    #expect(height("", rows: 3, limit: nil, grows: false) == capped)
  }
}
#endif
