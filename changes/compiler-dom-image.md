---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `Image` (was B0960), its `.contentFit` (an image's own) and
  `.aspectRatio`. A modifier the DOM draws elsewhere but not on a given node yet (an image's
  `.tint`) is B0960 naming both, not a modifier that does nothing.
