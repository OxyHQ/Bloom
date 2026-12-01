---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `TrustBadge(score).size(.xs)` on Kotlin: the runtime's `TrustBadge` composable draws the seal
  as React Native's `TrustBadge` does (a plain solid seal filling the size's box, the theme's grey
  at score 1 blending to the verified blue at 100, nothing at 0, an image named "Trust level N of
  100" in Bloom's languages, a button with `.onPress`).
  Mention's islands draw an author's badge with it.
- The Kotlin runtime's icons gain `.verifiedBadgeLine`, `.eyeOff` and `.alert` (an author's trust
  badge, a sensitive media's cover and its content-warning row).
