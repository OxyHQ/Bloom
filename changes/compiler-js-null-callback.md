---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@jsNull` on a function type's parameter: `let onSelect: (@jsNull String?) -> Void` is declared
  `(p0: string | null) => void`, and calling it passes `none` as `null`, as a TS callback handed in
  reads it (a `useState<string | null>` setter). Elsewhere in a type, or on a parameter that is not
  optional, it is B0106.
- A `@jsNull` field defaulted to `none` (`@jsNull var boosts: Double? = none`) is declared optional,
  `boosts?: number | null`, so a TS caller may leave it out; Bloom's own construction writes `null`.
