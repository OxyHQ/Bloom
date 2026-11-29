---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `Comparable`: `static func < (a: T, b: T) -> Bool` orders a type. `a < b` calls it, `>`, `<=` and `>=` are read through it, and `xs.sorted()`, `min()` and `max()` use it. An enum of plain cases declared `Comparable` is ordered by its cases, as Swift synthesizes it. tree-sitter reads `static func <`. **CheckResult:** `orderings` (`Ordering::Lt`, `Ordering::Cases`).
