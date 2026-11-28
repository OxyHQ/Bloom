---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's variadic parameters: `func sum(_ xs: Int...) -> Int` takes any number of `Int`s, and `xs` is an `[Int]` in the body. It is the same rest parameter as `..xs: [Int]`, and `bloom fmt` keeps whichever spelling is written. tree-sitter's `parameter` takes `...`.
