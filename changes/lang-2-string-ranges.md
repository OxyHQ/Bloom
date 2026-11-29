---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A string is sliced by a range of character offsets: `s[1..<3]`, `s[2...]`, `s[..<n]`, `s[...n]`
  (Bloom's `Int` offsets where Swift takes `String.Index`, counted in characters as `count` is).
  `s.slice(a, b)` is deprecated for `s[a..<b]` (B0951, with the fix-it), and `s.match(re)` for
  `firstMatch(of:)` / `matches(of:)` with a `Regex`.
