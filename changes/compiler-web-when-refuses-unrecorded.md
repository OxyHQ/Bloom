---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A web build (`bloom check`, `bloom build web`, `bloom dev web`) refuses (B0960) a modifier in a `.when(…)` variant the DOM's recorder does not record: one outside the spec's variant list (a settled condition's `v.accessibilityHidden()`), `.shadow` and `.childSpacing` (which the DOM draws on no chain), and a live condition (`.hovered`, `.md`) inside another variant. A variant inside a variant under a settled condition (`v.when(on) { w in … }`) compiles to the recorder, its trailing closure included.
