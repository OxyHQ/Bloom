---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `$0.0` (a closure's shorthand argument's tuple index, `zip(a, b).map { $0.0 }`) is read as one, not as `$` and the float `0.0`. Before, it was B0101.
- The standard library gains Swift's `stride(from:through:by:)`, which includes its end, beside `stride(from:to:by:)`.
