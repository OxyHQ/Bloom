#if os(macOS)
import AppKit
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct CardSectionTests {
  @Test func eachSectionOwnsItsVerticalInset() {
    func height(of view: some View) -> CGFloat {
      NSHostingView(rootView: view.frame(width: 320).fixedSize(horizontal: false, vertical: true)).fittingSize.height
    }
    let item = SwiftUI.Color.red.frame(width: 44, height: 44)
    #expect(height(of: CardHeader { item }) == 68)
    #expect(height(of: CardBody(item)) == 60)
    #expect(height(of: CardFooter(item, item)) == 68)
    let header = CardHeader(CardTitle("Plan").lines(1), CardDescription("Two steps").lines(2))
    #expect(height(of: header) >= 60)
  }
}
#endif
