---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `VirtualList` inside a view that scrolls (under other views in a screen's stack) no longer crashes the
  app on Android: it is a column as long as its rows there, and lazy only where it has a height.
