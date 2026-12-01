---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: an `EmptyState`'s `.action(…)` given by the view's own func (Mention's
  `.action(actionButton())`) compiles: the func's `if`s choose the button, or none. A button
  written with a builder (`Button { Icon(…); Text(…) }`, its glyph shown only when there is one)
  and a press that waits (`.onPress { try await retry() }`) are read as the action too.
