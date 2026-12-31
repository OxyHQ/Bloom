---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- On the web, `VirtualList` refreshes a changed value under the same key while
  retaining the row's state. Repeated keys no longer leave extra rows or active
  listeners behind when a list changes.
