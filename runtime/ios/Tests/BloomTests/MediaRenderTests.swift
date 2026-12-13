import Foundation
import Testing
@testable import Bloom

// A render's progress is heard on its caller's actor, as every progress of the runtime is: a function of the app's that is no actor's
// hands its own progress on to a render with nothing sent (oxy's `encodedForUpload` re-encoding a video stopped Gemies' iOS build with
// "sending 'onProgress' risks causing data races" while the render's progress was the main actor's).

/// What an app's upload does: its own progress, a closure that is no actor's, handed on to a render. A Bloom function that is no actor's
/// runs on its caller's (`nonisolated(nonsending)`, the apps' `NonisolatedNonsendingByDefault`).
nonisolated(nonsending) private func reencoded(_ url: BloomURL, onProgress: @escaping (Double) -> Void) async -> RenderedMedia? {
  await MediaRender.transcode(url, maxShortSide: 720, bitrate: 2_000_000, onProgress: { onProgress($0) })
}

@Suite struct MediaRenderTests {
  @MainActor @Test func aRenderHearsItsCallersOwnProgress() async {
    var heard: [Double] = []
    let url = BloomURL(Foundation.URL(string: "file:///tmp/clip.mov")!)!
    // iOS makes no render yet: none, and no progress.
    #expect(await reencoded(url, onProgress: { heard.append($0) }) == nil)
    #expect(await MediaRender.join([], onProgress: { heard.append($0) }) == nil)
    #expect(await MediaRender.compose(url, video: true, onProgress: { heard.append($0) }) == nil)
    #expect(heard.isEmpty)
  }
}
