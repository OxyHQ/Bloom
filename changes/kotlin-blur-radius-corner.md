---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Kotlin: `.blur(radius)` beside `.corner(…)` keeps its radius (`bloomBlur(0.5)`): the corner was merged into it as into the island
  `.blur()`'s material, and the Kotlin did not compile ("Argument already passed for this parameter").
