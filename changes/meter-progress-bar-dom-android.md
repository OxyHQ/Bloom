---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Meter(value, total)` and `ProgressBar(value, total)` are drawn on the DOM and on Android (they were B0960 and a Kotlin build
  error): the bar alone, as wide as its room, with `.tint`, `.trackTint` (a role at an opacity too, `white/25`), `.thickness`,
  `.valueText` and `.decorative()`; the DOM also takes `.barCorner` and `.fillDuration`. A `StatBar`'s and a `SplitBar`'s colours
  take a role at an opacity too.
