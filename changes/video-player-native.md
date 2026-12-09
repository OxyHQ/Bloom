---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android and iOS draw Bloom's video player under `Video(…).controls(.automatic)`, as the DOM does (`VideoControls.kt` over media3, the
  picture moving to a window of its own in full screen with the same decoder and surface, the system bars hidden and a wide video turning
  the phone on its side; `Video.swift` over AVPlayer, with picture in picture where the device has it). Android's video reports its buffered
  position, waiting for data, a failure (a retry loads it again from where it was), its shape and its end, and plays at the controls' speed.
  `.labels({ … })` is the runtime's `VideoLabels` on Kotlin and `.labels(play: …)` on SwiftUI; `.onTimeUpdate` and `.onEnded` are the
  view's own. SwiftUI had no `Video` or `VideoPlayer` at all. The glyphs `replay10`, `forward10`, `volumeDown`, `expandDiagonalS`,
  `collapseDiagonal` are in Android's set and `pictureInPicture`, `pictureInPictureExit` in Bloom's.
