---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `mutating func` on a struct or an enum: the member changes `self`, and a call on a `var` (or a `var`'s field) writes the changed copy back to its place. A copy taken before keeps its value. Calling it on a `let` is B0403, and `mutating` in a class is B0106. tree-sitter's `member_modifier` takes `mutating`. **AST:** `Modifiers.is_mutating`. **CheckResult:** `mutating_receivers`.
