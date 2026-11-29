---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A stored property without a type takes its default initializer's type, as Swift's does:
  `var tags = [String]()`, `var counts = [String: Int]()`, `var seen = Set<Int>()`,
  `var at = Date()`, `var note = Note()`. Before, only a literal default could stand in for the
  type (B0101).
