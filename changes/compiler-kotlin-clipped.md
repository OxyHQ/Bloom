---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- **Kotlin builds that use `.clipped()` compile again.** The emitter wrote `bloomClipped`, but the
  runtime had no such modifier. The view now draws its content inside its bounds (React Native's
  `overflow: "hidden"`), rounded by its `.corner(…)`, and `.clipped(false)` clips nothing.
  PostItem's quote and poll cards use it.
