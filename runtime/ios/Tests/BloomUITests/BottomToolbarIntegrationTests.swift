#if canImport(SwiftUI)
import Bloom
import SwiftUI
import Testing
@testable import BloomUI
#if canImport(AppKit) && !targetEnvironment(macCatalyst)
import AppKit
#endif

@Suite @MainActor struct BottomToolbarIntegrationTests {
  @Test func tabsUseTheCatalogAndItsFilledForms() {
    let icons: [(String, Glyph, Glyph)] = [
      ("star", .star, .starFill), ("layoutGrid", .layoutGrid, .layoutGridFill),
      ("bookmark", .bookmark, .bookmarkFill), ("bankCard", .bankCard, .bankCardFill),
      ("image", .image, .imageFill), ("phone", .phone, .phoneFill),
      ("notifications", .notification, .notificationFill), ("profile", .user, .userFill),
      ("settings", .settings3, .settings3Fill), ("unknown", .home, .home),
    ]
    for (name, base, active) in icons {
      let item = BloomTabItem(Bloom.Tab(route: name, title: name, icon: name))
      #expect(item.glyph == base)
      #expect(item.selectedGlyph == active)
    }
  }

  #if canImport(AppKit) && !targetEnvironment(macCatalyst)
  @Test func navigatorSearchReplacesLocalTabs() {
    let rail = BloomUI.BottomBar(Bloom.Tab(route: "apps", title: "Apps", icon: "layoutGrid"))
    let normal = NSHostingView(rootView: rail.frame(width: 350))
    let searching = NSHostingView(rootView: rail.environment(\.bloomSearchReplacesTabs, true).frame(width: 350))
    #expect(normal.fittingSize.height > 0)
    #expect(searching.fittingSize.height == 0)
  }
  #endif
}
#endif
