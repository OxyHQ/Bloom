---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a view passed as a value compiles. This covers a view's `View?` prop or a function's
  `View` parameter given a `Group { … }`, another node, or a ternary of one and `none` (a list's
  header, a card's badge). Each is the lambda that draws it; before, the node's call was passed as
  the value, which kotlinc rejected.
