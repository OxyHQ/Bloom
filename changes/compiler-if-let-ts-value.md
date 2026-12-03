---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `if let v = value` of a TS value Bloom does not map (an entry of a
  `Readonly<Record<string, T | undefined>>`, a `?.` read of one) tests it for `null` on TS and the
  DOM, as it does an optional. It emitted `if (true)` (or `(($t = x?.y), true)` in a later clause)
  and then read the value unguarded, so a missing key threw at runtime.
