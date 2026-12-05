---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Kotlin glyph set has `film` (`Icon(.film)`, Remix's film strip), which Mention's profile draws in an
  empty video cell and which was `Unresolved reference 'film'` in the generated Kotlin. Every other glyph
  Mention's `.bloom` sources name (78 of them, found by reading each `.name` against Remix's set) was
  already there.
