---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `Image(source, alt)`, Bloom's image without React, as react-native-web draws
  it: a clipped box taking its frame, corner and background, the picture a background layer at its
  `.contentFit` (`cover`, `contain`, `fill`, or `none` and `scale-down` at its own size scaled down
  to fit), and a hidden `<img>` named by `alt`. `.aspectRatio` on an image with no width or height
  of its own takes its column's width, as on the React path; on any other view it is its box's.
- A corner written as a number on the DOM (`.corner("15")`) is points; it drew no radius before.
