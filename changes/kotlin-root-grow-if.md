---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a view whose body is one `if` (or `if let`, `else if`) whose every branch's root grows takes the room left in its caller's
  row or column, as on the web and SwiftUI: the call passes Compose's weight in, which only a body that was one plain chain got. A
  branch that does not grow, or a missing `else`, passes none.
