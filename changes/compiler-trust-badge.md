---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `TrustBadge(level).size(.xs)` on Kotlin: the runtime's `TrustBadge` composable draws the seal
  as React Native's `TrustBadge` does (the level's shape and colour, the size's box, the level 4
  ring, an image named "Trust level N of 4" in Bloom's languages, a button with `.onPress`).
  Mention's islands draw an author's badge with it.
- The Kotlin runtime's icons gain `.verifiedBadgeLine`, `.eyeOff` and `.alert` (an author's trust
  badge, a sensitive media's cover and its content-warning row).
