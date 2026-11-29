---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `prices.reduce(0, +)` over `[Double]` compiles: an initial number literal is typed by the
  combining function, as Swift types a literal in context, where it was an `Int` before the
  function was seen (B0201). `prices.reduce(0) { $0 + ($1 > 100 ? 1 : 0) }` still counts in `Int`.
