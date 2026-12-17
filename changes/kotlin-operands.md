---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android: a dictionary write keyed by `??` (`ready[conversation ?? ""] = []`) keeps the key whole, `ready + ((conversation ?: "")
  to …)`: Kotlin's `to` binds tighter than `?:`, and kotlinc refused `conversation ?: ("" to …)`.
- Android: a closure's shorthand parameter called (`starLabel.map { $0(star) } ?? …`) is the lambda's `it`, never `$0`, which
  kotlinc refused.
