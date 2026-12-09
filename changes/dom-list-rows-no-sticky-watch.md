---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- On the DOM a `VirtualList` without `.stickyIndices` builds no computation per row to watch whether the row is pinned.
