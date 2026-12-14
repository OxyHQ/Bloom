---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- An `Avatar` with no picture and no name draws Bloom's person glyph (`GlyphPerson`, 0.6 of the disc, in the muted ink on the
  disc's fill) on the web, where it was an empty disc. The rule is one on every platform: the picture, else the initials disc,
  else the glyph. An `AvatarGroup` member with neither draws the same glyph.
