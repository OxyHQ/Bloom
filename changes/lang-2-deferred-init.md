---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's deferred initialization: `let label: String` (or `var n: Int`) with no value, assigned
  later. A `let` is assigned exactly once on every path before it is read; a read before that, a
  second assignment, or an assignment in a loop or a closure is B0405. It compiles to TS's
  `let label: string;`. tree-sitter reads it (`deferred_declaration`) and `bloom fmt` keeps it.
