---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin, `.aspectRatio(r)` with a ratio of 0, a negative one or NaN sets no ratio, as React
  Native ignores it, where Compose threw during composition and took the screen down. An `Int`
  ratio read from data (an image whose size is unknown) can be 0.
