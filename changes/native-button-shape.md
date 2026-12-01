---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `Button(…).shape(.circle | .pill | .fit)` on Kotlin, as Bloom's React Native button: `.circle`
  is its square icon button (as wide as the size's height, no side padding), `.pill` the wide one
  (1.5 times as wide), `.fit` at least as wide as it is tall. It used to be emitted as
  `shape = Tokens.circle`, which kotlinc rejected (Mention's Explore header search button, which
  kept all of `MentionSearch` from compiling).
