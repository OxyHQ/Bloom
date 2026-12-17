#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

// `Item(…).leadingView(…)` on Swift: the system's menu row draws a picture, not a view, so the row's view is drawn into one (its glyph's
// 20 pt box at 3×, in its own colours), as `bloomMenuGlyphImage` draws a glyph; a row with one keeps it beside its title.
@MainActor @Suite struct MenuLeadingViewTests {
  @Test func aRowsViewIsDrawnAsItsPicture() {
    #expect(bloomMenuViewImage(AnyView(Circle().fill(Color.green)), recipe: BloomRecipe(), palette: .unresolved) != nil)
  }

  @Test func aRowTakesAViewAsAValueOrABuilder() {
    let rows: [BloomMenuItem] = [
      BloomMenuItem("Edit Pepe").leadingView(Circle().fill(Color.green)).bloomSubtitle("Gemie").destructive(),
      BloomMenuItem("Search").leadingView { Rectangle() },
    ]
    #expect(rows.count == 2)
  }
}
#endif
