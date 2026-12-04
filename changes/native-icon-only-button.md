---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A Button whose only content is an icon (`Button(Icon(.more))`) is Bloom's square icon button on
  Kotlin, as React Native draws it (`isSquare`): as wide as it is high, with no side padding (a
  circle at the pill's radius) and the icon button's glyph (14, 16, 20 and 20 dp by size). It was
  drawn as a text button, so Mention's profile "…" was a 106x94 px oval with a 16 dp glyph on the
  Pixel 8a against React Native's 94x94 circle with a 20 dp glyph.
