---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM runtime's admonition paints its tone's wash as Bloom's React path does
  (`SurfacePaint composite`): first composited onto the surface it sits on, at each surface depth,
  then tinted as an opaque fill. Before, the 24% wash sat straight over the material's filtered
  backdrop. In dark it read lighter and bluer: rgb(63, 57, 106) where Bloom paints
  rgb(45, 33, 76). DeckSettings' parity row for it is now 0 in both modes.
