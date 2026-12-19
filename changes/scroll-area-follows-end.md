---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '.defaultScrollAnchor(.bottom), .onAwayFromBottom and .scrollToEnd on a ScrollArea'
---

- A bounded `ScrollArea` can follow its end, as a command's output does: `.defaultScrollAnchor(.bottom)` opens it at its end and
  keeps the end in view as the content grows while the reader is there (scrolled up, nothing moves under them);
  `.onAwayFromBottom { away in … }` says when the end has left the view (more than a line, 24) and come back, for a "Jump to
  latest" button; `.scrollToEnd($jump)` is the request that button writes: the area goes to its end, follows again and writes
  `false` back. The web anchors it in CSS with an end mark, as a list's (`overflow-anchor`, `scroll-initial-target`, the
  browser's observer of the mark); Android offsets its scroll to the end as the content grows; iOS takes SwiftUI's
  `defaultScrollAnchor` and a `ScrollViewReader`, and tells `onAwayFromBottom` from iOS 18's scroll geometry.
