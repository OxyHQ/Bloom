---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- An `Avatar` with no picture and no name draws Bloom's person glyph (`GlyphPerson`, 0.6 of the disc, in the muted ink) on Android
  and iOS too, as on the web: Android drew a blue 3D person picture of its own (gone from the runtime, with its embedded JPEG) and
  iOS an empty disc. A blank name is no name on Android (the glyph, not a `?` disc) and iOS (its first letter after the spaces).
