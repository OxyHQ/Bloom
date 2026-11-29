---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A deprecated JS conversion in an optional chain gets a fix-it too: `b?.s.toInt()` is
  `(b?.s).flatMap { Int($0) }`, `b?.n.toFloat()` is `(b?.n).map { Double($0) }` and
  `s?.toInt()` is `s.flatMap { Int($0) }`.
