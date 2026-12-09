---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `.when(…) { v in … }` variant on the DOM records every modifier of the spec's list (`variants.modifiers`): the recorder's methods are made from that list, so `v.font("48")`, `v.leading`, `v.weight`, `v.border`, `v.allowsHitTesting`, `v.scale`, `v.rotation`, `v.offset` and a variant inside a variant (`v.when(on) { w in … }`) draw, and a modifier the spec adds is a type error in the runtime until it records it, never `v.font is not a function` and a blank page (Gemies' welcome headline). Breakpoint and state variants have rules for the new properties (`font-size`, `line-height`, `font-weight`, the texts' `--bl-text-*`, the borders, `pointer-events`, `scale`, `rotate`, `transform`).
