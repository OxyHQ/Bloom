---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `Button(title) { action }` with a title that is a value, not a literal (a name, a field, a
  ternary or `??` of them), takes the trailing closure as its action, as SwiftUI's
  `Button(_:action:)` does; it was read as the button's content (B0201, "expected `View?`"). A node
  first (`Button(Text(t)) { … }`) keeps Bloom's form.
