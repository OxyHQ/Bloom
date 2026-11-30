---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `if let x = b.known` and `guard let x = b.known`, where `known` is a computed property (an
  extension's `var`), bind its value once: `const $t = Box$known(b)`. The emit used to call the
  getter again at each use of `x`, which ran it more than once, and tsc strict refused the call
  (TS narrows no call's result). The same holds for a conditional binding's later clause, a
  protocol cast's subject and a value compared field by field (oxy-core-bloom-1's G5).
