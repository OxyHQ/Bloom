---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- **On Kotlin, a text in a box shorter than its lines is drawn whole.** React Native lets the
  lines overflow their box, centred by the row's alignment. Kotlin instead cut off the last line's
  descenders, for example on PostItem's "Reposted by" line in its 18-high row at a font scale of
  1.15. The runtime's `Text` now keeps its own height and overflows evenly above and below the box,
  and the box's size is unchanged. `.clipped()` and `.corner(…)` still clip.
