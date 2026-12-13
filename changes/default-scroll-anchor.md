---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `VirtualList(…).defaultScrollAnchor(.bottom)` (SwiftUI's) and `.onAwayFromBottom { away in … }`: a list that starts from its end, as a
  conversation does. Its rows rest at the foot of their room, it opens at its newest row in its first frame, and a row arriving while the
  reader is at the end keeps the end in view; away from it nothing moves under them, and `.onAwayFromBottom` says so. The web does it in
  CSS (`scroll-initial-target`, `overflow-anchor` while the end is in view, `vlist-bottom-anchor.test.ts`) and places a screen drawn after
  the page loaded at its end with its scroll restoration; Android lays out a reversed `LazyColumn` (`FirstFrameLayoutTest`: the last row
  at the foot from the first frame); iOS takes SwiftUI's `defaultScrollAnchor`.
