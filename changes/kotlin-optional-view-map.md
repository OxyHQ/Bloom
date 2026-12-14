---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: an optional mapped to a view and passed for a view prop that may be absent (`trimmed: quote.map { q in Text(q) }`)
  compiles. It is now the lambda that draws the view when the optional holds a value, and `null` otherwise. It used to be the
  view's `Unit?`, which kotlinc refused.
