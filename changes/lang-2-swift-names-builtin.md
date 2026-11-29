---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Swift spellings of the standard library's string and array members (`hasPrefix`,
  `components(separatedBy:)`, `first(where:)`, `firstIndex(of:)`, `contains(where:)`,
  `allSatisfy`, `element(at:)`, …) are the compiler's own members, emitted as directly as the JS
  ones (no standard library call), and `xs.contains { … }` takes a predicate. `bloom fmt
  --fix-only` applies the deprecation fix-its and keeps the file's layout.
