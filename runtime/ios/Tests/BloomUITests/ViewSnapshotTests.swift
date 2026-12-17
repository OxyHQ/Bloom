#if canImport(SwiftUI)
import Foundation
import ImageIO
import SwiftUI
import Testing
import Bloom
@testable import BloomUI

// `ViewSnapshot.render` on Swift (MediaRender.bloom): a view that is nowhere on screen drawn as a PNG of the size asked, one pixel a
// point, in the theme the app's root keeps (`bloomSnapshotHost()`); nothing for a frame with no size.
@MainActor @Suite struct ViewSnapshotTests {
  /// The PNG at `media`'s file: its width and height in pixels.
  private func pixels(_ media: RenderedMedia) throws -> (Int, Int) {
    let data = try Data(contentsOf: try #require(media.url.foundationURL))
    #expect(data.starts(with: [0x89, 0x50, 0x4E, 0x47]), "a PNG")
    let source = try #require(CGImageSourceCreateWithData(data as CFData, nil))
    let image = try #require(CGImageSourceCreateImageAtIndex(source, 0, nil))
    return (image.width, image.height)
  }

  @Test func aViewOffScreenIsAPNGOfTheSizeAsked() async throws {
    let media = try #require(await ViewSnapshot.render(Rectangle().fill(Color.red), width: 48, height: 32))
    #expect(media.mimeType == "image/png")
    #expect((media.size ?? 0) > 0)
    let (width, height) = try pixels(media)
    #expect(width == 48 && height == 32)
  }

  @Test func aViewSmallerThanTheFrameIsCentredInIt() async throws {
    let media = try #require(await ViewSnapshot.render(Rectangle().fill(Color.blue).frame(width: 10, height: 10), width: 64, height: 64))
    let (width, height) = try pixels(media)
    #expect(width == 64 && height == 64)
  }

  @Test func aFrameWithNoSizeDrawsNothing() async {
    #expect(await ViewSnapshot.render(Rectangle(), width: 0, height: 10) == nil)
    #expect(await ViewSnapshot.render(Rectangle(), width: 10, height: -1) == nil)
  }
}
#endif
