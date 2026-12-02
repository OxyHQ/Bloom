---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: a run of a Text takes `.font` (its size, and the token's weight when the run sets none)
  and `.background` (a highlight behind its glyphs), as PostItem's thread chip
  `Text(" 1/3 ").font("11").background(.surface)` does. A run's `.corner` and `.label` draw
  nothing on Android, where React Native's nested Text ignores a radius and has no label of its
  own; they are no longer reported as not covered.
