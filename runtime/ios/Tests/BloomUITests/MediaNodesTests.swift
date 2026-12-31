#if canImport(SwiftUI)
import Bloom
import SwiftUI
import Testing
@testable import BloomUI

@Suite struct GalleryMetricsTests {
  @Test func adaptiveViewerUsesTheDarkScrimAndProtectsTextWhenBlurIsOff() {
    let tint = BloomBackdrop.scrimOpacity(protectContent: true, reduceTransparency: false, contrast: .standard)
    #expect(tint == GlassTokens.scrimAlpha)
    #expect(tint > 0 && tint < 1)
    #expect(BloomBackdrop.scrimOpacity(protectContent: true, reduceTransparency: true, contrast: .standard) == 1)
    #expect(BloomBackdrop.scrimOpacity(protectContent: true, reduceTransparency: false, contrast: .increased) == 1)
  }

  @Test func detailsNeverOverlapThePresentingScreensText() {
    #expect(GalleryMetrics.canvasAlpha(0) == 0)
    #expect(GalleryMetrics.detailsAlpha(1) == 1)
    #expect(abs(GalleryMetrics.detailsAlpha(0.9) - 0.5) < 1e-6)
    for step in 0...100 {
      let progress = Double(step) / 100
      #expect(GalleryMetrics.canvasAlpha(progress) == 1 || GalleryMetrics.detailsAlpha(progress) == 0)
    }
  }

  @Test func fitsToNinetyPercentOfTheNarrowerSide() {
    // A wide picture on a tall screen: 0.9 of the width.
    let wide = GalleryMetrics.fitted(ratio: 2, width: 400, height: 800)
    #expect(abs(wide.width - 360) < 0.001)
    #expect(abs(wide.height - 180) < 0.001)
    // A tall picture on a wide screen: 0.9 of the height.
    let tall = GalleryMetrics.fitted(ratio: 0.5, width: 800, height: 400)
    #expect(abs(tall.height - 360) < 0.001)
    #expect(abs(tall.width - 180) < 0.001)
  }

  @Test func adaptivePortraitLeavesSpaceForTheHeaderAndFooter() {
    let ratio = 390.0 / 844
    let size = CGSize(width: 402, height: 874)
    let photo = GalleryMetrics.picture(ratio: ratio, canvas: size, adaptive: true, top: 132, bottom: 180)
    #expect(photo.minY == 132)
    #expect(photo.maxY == 694)
    #expect(abs(photo.width / photo.height - ratio) < 0.0001)
    #expect(abs(photo.midX - size.width / 2) < 0.001)
  }

  @Test func aHiddenFooterAndOtherOrientationsKeepTheFullViewer() {
    let size = CGSize(width: 402, height: 874)
    for (ratio, adaptive) in [(0.5, false), (1.0, true), (1.5, true)] {
      let photo = GalleryMetrics.picture(ratio: ratio, canvas: size, adaptive: adaptive, top: 132, bottom: 180)
      #expect(photo.size == GalleryMetrics.fitted(ratio: ratio, width: size.width, height: size.height, adaptive: adaptive))
      #expect(abs(photo.width - size.width * (adaptive ? 0.96 : 0.9)) < 0.001)
      #expect(abs(photo.midY - size.height / 2) < 0.001)
    }
  }

  @Test func detailsOnlyMovePhotosThatWouldOverlapAControl() {
    let size = CGSize(width: 400, height: 800)
    let visible = GalleryMetrics.picture(ratio: 0.6, canvas: size, adaptive: true, top: 100, bottom: 54)
    let hidden = GalleryMetrics.picture(ratio: 0.6, canvas: size, adaptive: true, top: 100, bottom: 34)
    #expect(visible == hidden)
    #expect(abs(visible.minY - 100) < 0.001)
    let tall = GalleryMetrics.picture(ratio: 0.45, canvas: size, adaptive: true, top: 100, bottom: 34)
    #expect(abs(tall.minY - 100) < 0.001)
    #expect(abs(tall.maxY - 766) < 0.001)
  }

  @Test func ratioFallsBackToFourThirds() {
    #expect(GalleryMetrics.ratio(of: GalleryMedia(uri: "a")) == 4.0 / 3.0)
    #expect(GalleryMetrics.ratio(of: GalleryMedia(uri: "a", aspectRatio: 0)) == 4.0 / 3.0)
    #expect(GalleryMetrics.ratio(of: GalleryMedia(uri: "a", aspectRatio: .infinity)) == 4.0 / 3.0)
    #expect(GalleryMetrics.ratio(of: GalleryMedia(uri: "a", aspectRatio: 1.5)) == 1.5)
  }

  @Test func cornerTokensAndPoints() {
    #expect(GalleryMetrics.cornerPoints("15") == 15)
    #expect(GalleryMetrics.cornerPoints("sm") == 8)
    #expect(GalleryMetrics.cornerPoints("3xl") == 28)
    #expect(GalleryMetrics.cornerPoints("md") == 12)
    #expect(GalleryMetrics.isCircle("full"))
    #expect(!GalleryMetrics.isCircle("15"))
  }

  @Test func dragShrinksDimsAndDismisses() {
    #expect(GalleryMetrics.dragScale(dragY: 0, height: 800) == 1)
    #expect(GalleryMetrics.dragScale(dragY: 200, height: 800) == 0.5)
    #expect(GalleryMetrics.dragScale(dragY: -800, height: 800) == 0.5)
    #expect(GalleryMetrics.backdrop(fade: 1, dragY: 120, height: 800) == 0.5)
    #expect(GalleryMetrics.backdrop(fade: 1, dragY: 400, height: 800) == 0)
    #expect(!GalleryMetrics.dismisses(dragY: 120, height: 800))
    #expect(GalleryMetrics.dismisses(dragY: -121, height: 800))
  }

  @Test func counterPanAndCaption() {
    #expect(GalleryMetrics.counter(page: 1, count: 5) == "2 / 5")
    let pan = GalleryMetrics.pan(.zero, by: CGSize(width: 1000, height: 10), zoom: 2)
    #expect(pan.width == 200)
    #expect(abs(pan.height - 8) < 0.001)
    #expect(GalleryMetrics.footerInset == 48)
    #expect(GalleryMetrics.footerSpacing == 10)
  }
}

@Suite struct PackedImageTests {
  @Test func aGridAndItsGalleryResolveTheSameLocalPhoto() throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".bundle")
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: root) }
    try Data().write(to: root.appendingPathComponent("sea.day.jpg"))
    let bundle = try #require(Bundle(url: root))
    let original = try #require(PackedImage.url("sea.day", in: bundle))
    #expect(PackedImage.url("/resources/sea.day.jpg", in: bundle) == original)
    #expect(PackedImage.url("resources/sea.day.jpg", in: bundle) == original)
    for path in ["/resources/sea.day.png", "../sea.day.jpg", "https://example.org/resources/sea.day.jpg",
                 "/resources/../sea.day.jpg", "/resources/private/sea.day.jpg", "/resources/Info.plist", ""] {
      #expect(PackedImage.url(path, in: bundle) == nil)
    }
  }
}

@Suite struct DeckGeometryTests {
  @Test func growingPanelsShareTheRoomUpToTheirWidest() {
    let widths = DeckGeometry.widths(
      [(width: 300, low: 0, high: 300, grow: false), (width: 300, low: 200, high: 500, grow: true), (width: 300, low: 200, high: .infinity, grow: true)],
      viewport: 1424, gap: 8)
    // 1424 - 900 - 24 = 500 left: the second takes 200 (its widest), the third the other 300.
    #expect(widths == [300, 500, 600])
  }

  @Test func widthsHoldToTheirRange() {
    let widths = DeckGeometry.widths([(width: 100, low: 200, high: 400, grow: false)], viewport: 100, gap: 8)
    #expect(widths == [200])
  }

  @Test func separatorsResizeWithinTheirRange() {
    #expect(DeckGeometry.resized(start: 390, dx: 50, low: 300, high: 600) == 440)
    #expect(DeckGeometry.resized(start: 390, dx: -200, low: 300, high: 600) == 300)
    let pair = DeckGeometry.resizedPair(a: 300, b: 200, dy: 400)
    #expect(pair.0 == 500 && pair.1 == 0)
    let moved = DeckGeometry.resizedPair(a: 300, b: 200, dy: -100)
    #expect(moved.0 == 200 && moved.1 == 300)
  }

  @Test func aGripLandsInTheNearestSlot() {
    let order = ["a", "b", "c"]
    let starts = ["a": 0.0, "b": 400, "c": 800]
    let widths = ["a": 390.0, "b": 390, "c": 390]
    #expect(DeckGeometry.landing(of: "a", dx: 790, order: order, starts: starts, widths: widths) == 2)
    #expect(DeckGeometry.landing(of: "c", dx: -380, order: order, starts: starts, widths: widths) == 1)
    #expect(DeckGeometry.landing(of: "z", dx: 0, order: order, starts: starts, widths: widths) == nil)
  }
}

@Suite struct NavigationPanelTests {
  @Test func historyRoundTripsAsJSON() throws {
    let history = NavigationHistory(entries: [HistoryEntry(key: "p-0", path: "/"), HistoryEntry(key: "p-1", path: "/post/42")], index: 1)
    let data = try JSONEncoder().encode(history)
    #expect(try JSONDecoder().decode(NavigationHistory.self, from: data) == history)
    #expect(history.front?.path == "/post/42")
    #expect(NavigationHistory(entries: [], index: 0).front == nil)
  }

  @Test func tabsAreKeptInTheOrderFirstShown() {
    var visited = TabContentMotion.visited([String](), showing: "posts")
    visited = TabContentMotion.visited(visited, showing: "media")
    visited = TabContentMotion.visited(visited, showing: "posts")
    #expect(visited == ["posts", "media"])
  }

  @Test func jsMapReadsAndWritesInOrder() {
    var map: BloomUI.Map<String, Int> = BloomUI.Map()
    map.set("b", 2)
    map.set("a", 1)
    #expect(map.get("b") == 2)
    #expect(map.has("a"))
    #expect(map.size == 2)
    #expect(map.keys == ["b", "a"])
    let deleted = map.delete("b")
    let again = map.delete("b")
    #expect(deleted)
    #expect(!again)
    #expect(map.get("b") == nil)
  }
}

@Suite struct BottomSheetTests {
  @Test func ownModifiersRecordThePresentation() {
    let sheet = BottomSheet { SwiftUI.EmptyView() }.sizing(.fill).detached().bleed().maxHeightRatio(0.9).dragIndicator(.hidden)
    #expect(sheet.presentation.sizing == .fill)
    #expect(sheet.presentation.detached)
    #expect(sheet.presentation.bleed)
    #expect(sheet.presentation.maxHeightRatio == 0.9)
    #expect(sheet.presentation.dragIndicator == .hidden)
  }
}
#endif
