---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `Character` surface. `for ch in s` walks a string's characters as grapheme clusters, the way `s.count` counts them. `s.first` and `s.last` are a `Character?`. `ch.isLetter`, `isNumber`, `isWhitespace`, `isUppercase`, `isLowercase` and `isPunctuation` read a character. `String(x)` gives any value as text, as `"\(x)"` writes it. `Character` remains the standard library's `typealias Character = String`. **CheckResult:** `CallRes::Describe`.
