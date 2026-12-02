---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A slider's `.valueFormat { v in … }` and `.onCommit { v in … }` type `v` as the slider's value
  (a `Double`; a range slider's `[lower, upper]`), so `v.rounded()` lowers to `Math.round(v)`. It
  was left as `v.rounded()` in the TS output and threw when Mention's feed settings page drew.
- A Bloom method JS has none of (`rounded`, `truncated`, `clamped`, `formatted`, `lowercased`,
  `uppercased`, `trimmed`, `hasPrefix`, `hasSuffix`, `toInt`, `toFloat`, and a list's
  `enumerated`, `compactMap`, …) on a value Bloom could not type (an untyped closure parameter, a TS
  `any`, `number` or `string`) is error B0601, with the fix (give the value its type), instead of
  output that throws at run time.
