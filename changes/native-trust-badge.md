---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `TrustBadge(score)` as Bloom's React Native `TrustBadge`: the score
  clamped to 0..100 (0 draws nothing), one solid `RiVerifiedBadgeFill` seal (even-odd, its check
  cut out) filling the size's box (14, 16, 18, 22 for `xs`..`lg`), its colour the secondary text
  grey at 1 blended per sRGB channel toward `#0095F6`, exactly that at 100. It is an image named
  "Trust level N of 100" in the locale's language (`.label` replaces it); `.onPress` makes it a
  button whose tap the row around it does not get.
