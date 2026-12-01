---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `.sticky()` draws the view in place on Kotlin, as React Native does (the web holds it at its
  scroll's edge); it was a modifier the runtime does not have, which kotlinc rejected.
