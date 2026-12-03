---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- The Kotlin runtime's `VirtualList` uses Compose's cache window (`LazyLayoutCacheWindow`): rows
  within one viewport ahead of the scroll, in either direction, are composed and measured in idle
  frame time before they appear, and rows within half a viewport behind stay composed, so a short
  scroll back does not compose them again. Compose's default prefetched a single row ahead.
