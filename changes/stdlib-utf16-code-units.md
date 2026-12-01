---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `s.utf16.codeUnits`: a string's UTF-16 code units as `[Int]`, JS's `charCodeAt(i)` for each `i`
  (a surrogate pair is two), on TS and Kotlin. A hash TS computed from them (`h * 31 +
  s.charCodeAt(i)`, Mention's artwork accent) reads the same numbers.
