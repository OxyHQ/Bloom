#if canImport(SwiftUI)
import Foundation
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct VectorPortraitTests {
  @Test func framesRetainCoordinatesAndTheClippedNativeArtwork() throws {
    let bytes = Data(#"{"revision":1,"viewBox":[0,0,24,24],"opacity":1,"paths":[{"d":"M 2 2 H 22 V 22 H 2 Z","clip":"M 2 2 L 12 2 L 12 22 L 2 22 Z","fill":4294901760,"fillOpacity":1,"opacity":1}]}"#.utf8)
    let frame = try JSONDecoder().decode(BloomVectorPortrait.self, from: bytes)
    #expect(frame.length == 1)
    let expected = CGRect(x: 2, y: 2, width: 20, height: 20)
    #expect(frame.tracks[0].paths[0].boundingRect == expected)
    let bounds = try #require(frame.tracks[0].clips?.first?.boundingRect)
    #expect(bounds == CGRect(x: 2, y: 2, width: 10, height: 20))
    let image = try #require(ImageRenderer(content: BloomVectorPortraitView(frame, animate: false).frame(width: 20, height: 20)).cgImage)
    #expect(image.width == 20)
  }

  @Test func aMalformedLoopCannotReplaceItsRestFrame() {
    let truncated = Data(#"{"duration":0.1,"length":2,"viewBox":[0,0,24,24],"paths":[{"d":["M0 0L1 1Z"],"fill":-1,"fillOpacity":1,"opacity":[1,1]}]}"#.utf8)
    #expect(throws: DecodingError.self) { try JSONDecoder().decode(BloomVectorPortrait.self, from: truncated) }
    #expect(BloomAvatarPathData.parse("M1E-2 3H6.2e+1Z") != nil)
    #expect(BloomAvatarPathData.parse("M0 0 Q 0 0 1 1") == nil)
  }
}
#endif
