---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's optional pattern: `case let n?:`, `case (let a?, nil):` and `if case let n? = x` match a
  value that is not `none` and bind it (the `.some(n)` case), and `bloom fmt` keeps the `?`.
  tree-sitter reads it, and reads `..<n` and `...n` anywhere an expression goes.
