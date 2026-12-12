---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android's `Text(…).contentTransition(…)` rolls over the view's `.animation` timing, its length and its curve, as the web does
  (`.animation(.fade, value)`, `Animation.timingCurve(…)`), and over `roll` only when the view has none; it rolled over a fixed
  400 ms `roll` whatever the chain said. `RollTiming.kt` reads it, held on the JVM by `roll-timing-conformance.sh`.
