---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `Button(…).shape(.circle | .pill | .fit)` on Kotlin, as Bloom's React Native button. Around one
  glyph, `.circle` is its square icon button (as wide as the size's height, no side padding) and
  `.pill` the wide one (1.5 times as wide). A text button keeps its width under either. `.fit` makes
  any button at least as wide as it is tall. It used to be emitted as
  `shape = Tokens.circle`, which kotlinc rejected (Mention's Explore header search button, which
  kept all of `MentionSearch` from compiling).
