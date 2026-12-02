---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `.padding` written on an `EmptyState` (before any background, border or frame) is its own
  padding, as on React, where it is the component's `style` and replaces its 48 above and below:
  `EmptyState(…).padding(.vertical, "36")` is 36, not 48 + 36. A padding after another box modifier,
  or one repeating an edge, still pads a box around it.
