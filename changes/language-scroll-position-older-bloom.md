---
package: '@oxy.so/bloom-language'
bump: patch
section: Compatibility
---

- `.scrollPosition(id:)` on a `VirtualList` that does not page scrolls through Bloom 24.3.0's
  `VirtualListHandle.scrollToIndex`. The peer still allows `@oxy.so/bloom >=24.1.0`: on an older
  Bloom the written id no longer throws (`scrollToIndex is not a function`); the list skips the
  scroll, writes `none` back, and says once in development that it needs Bloom 24.3.0.
