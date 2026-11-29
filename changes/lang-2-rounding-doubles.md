---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- `x.rounded()`, `x.floor()`, `x.ceil()` and `x.truncated()` are `Double`s, as Swift's are
  (they were `Int`s); the emitted JS is unchanged (`Math.round` and the rest). Where an `Int` is
  needed it is B0201, whose fix-it writes `Int(x.rounded())`.
