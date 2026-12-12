---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- Android and SwiftUI: the toast stack sizes the rows behind to the front one in the same layout pass (a Compose `Layout`, a SwiftUI
  `Layout`) instead of measuring the front one and handing its height to the next frame, and narrows them against their own width as
  they are drawn (`graphicsLayer`, `visualEffect`). The rows behind no longer come in at their own height (on iOS, the whole stack's)
  for a frame.
- Android: `Slider` reads its track's width from its gesture's own box instead of keeping it in state, and the media viewer no longer
  subcomposes its screen (`BoxWithConstraints`) only to read the height a drag-to-dismiss compares with.
- SwiftUI: a top toolbar whose title comes with the scroll keeps the scroll offset only within the title's 20-point reveal, so a scroll
  past it does not render the toolbar again at each frame.
