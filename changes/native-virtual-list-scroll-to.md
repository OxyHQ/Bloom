---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `.scrollPosition(id: $top)` on a `VirtualList` that does not page scrolls the row whose
  id is written to the top (animated, under `.refreshable` too), then writes `none` back, so each
  write is a request. An id no row has yet waits for the rows. `.screen()` on a `VirtualList`
  compiles and draws nothing (the screen's first scroll is the screen's already).
