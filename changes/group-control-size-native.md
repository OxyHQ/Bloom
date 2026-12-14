---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android accepts `.controlSize` on a stack of buttons and `.size` on `ButtonGroup`.
  The group uses its own size or inherits the surrounding control size. SwiftUI keeps a compact
  icon button in a group at the same height as the other segments.
