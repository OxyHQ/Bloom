---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `Double` classification in every file, a package's or not: `Double.nan` and
  `Double.infinity` (JS's `NaN`, `Infinity`), the properties `isNaN`, `isFinite` and `isInfinite`,
  and `Int(exactly: x)` (`x` when it is a whole number, else `none`, JS's `Number.isInteger`).
  `Double(s)` is a string's number or `none`, so JS's `Number(s)` is `Double(s) ?? .nan`.
- `await Task.yield()` (Swift's): lets other work run first, one microtask's deferral on the web.
