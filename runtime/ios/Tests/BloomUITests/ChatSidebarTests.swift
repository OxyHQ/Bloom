#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct ChatSidebarTests {
  @Test func columnsCollapseOnlyInFlowAndCompactLeavesACloseTarget() {
    let compact = ChatSidebarGeometry(width: 390, desktop: true, expanded: 260, collapsed: 80, isCollapsed: true)
    #expect(!compact.persistent && compact.column == 260 && compact.travel == 272)
    let wide = ChatSidebarGeometry(width: 1024, desktop: true, expanded: 260, collapsed: 80, isCollapsed: true)
    #expect(wide.persistent && wide.column == 80 && wide.travel == 80)
    let narrow = ChatSidebarGeometry(width: 245, desktop: false, expanded: 400, collapsed: 80, isCollapsed: false)
    #expect(!narrow.persistent && narrow.travel == 201)
  }

  @Test func contentAndCorrectSidebarActuallyPaintInBothSizeClasses() throws {
    func sample(width: CGFloat, open: Bool) throws -> (Int, Int, Int) {
      let view = AiChatShell(SwiftUI.Color.blue, sidebar: { AnyView(SwiftUI.Color.red) },
                             mobileSidebar: { AnyView(SwiftUI.Color.green) })
        .navOpen(.constant(open))
        .frame(width: width, height: 100)
      let image = try #require(ImageRenderer(content: view).cgImage)
      let space = CGColorSpace(name: CGColorSpace.sRGB)!
      var data = [UInt8](repeating: 0, count: image.width * image.height * 4)
      try data.withUnsafeMutableBytes { bytes in
        let context = try #require(CGContext(data: bytes.baseAddress, width: image.width,
          height: image.height, bitsPerComponent: 8, bytesPerRow: 4 * image.width, space: space,
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
      }
      let start = 4 * (image.width * (image.height / 2) + 20)
      return (Int(data[start]), Int(data[start + 1]), Int(data[start + 2]))
    }
    let closed = try sample(width: 390, open: false)
    let revealed = try sample(width: 390, open: true)
    let desktop = try sample(width: 1200, open: false)
    #expect(closed.2 > max(closed.0, closed.1))
    #expect(revealed.1 > max(revealed.0, revealed.2))
    #expect(desktop.0 > max(desktop.1, desktop.2))
  }
}
#endif
