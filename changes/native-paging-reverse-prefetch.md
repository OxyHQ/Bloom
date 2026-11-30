---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Kotlin: a paging `VirtualList` at rest also composes the page two away against the last swipe,
  once the page two away in its direction is ready and the list has rested for a second. A swipe
  back then finds its page composed. While the list moves, that work waits.
