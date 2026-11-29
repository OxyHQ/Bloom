---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A range's bounds may be any `Comparable` type: a struct with its own `static func <` (or a
  `T: Comparable`), whose `contains` compares through it. `extension Range { … }` and
  `extension ClosedRange { … }` add members over the range's `Bound` (Swift's), called on a range
  as its own.
