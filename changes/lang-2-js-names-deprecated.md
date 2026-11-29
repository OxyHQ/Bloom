---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Deprecated
---

- The standard library's JS-named members are deprecated for their Swift spellings (B0951, with
  the Swift spelling as the fix-it; an error in the next major): `startsWith` → `hasPrefix`,
  `endsWith` → `hasSuffix`, `split(sep)` → `components(separatedBy:)`, `replace(a, b)` →
  `replacingOccurrences(of:with:)`, `toInt()` → `Int(s)`, `toFloat()` → `Double(x)`, and on an
  array `find` → `first(where:)`, `findIndex` → `firstIndex(where:)`, `indexOf` →
  `firstIndex(of:)`, `any` → `contains(where:)`, `all` → `allSatisfy`, `at` → `element(at:)`,
  `slice(a, b)` → `xs[a..<b]`.
