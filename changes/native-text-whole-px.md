---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Text on Kotlin is set at React Native's size, a whole number of pixels with the font's size
  rounded up, as `TextAttributeProps.setFontSize` does after the system font scale. Compose drew
  the exact size, a fraction of a pixel smaller. At font scale 1.15 on the Pixel 8a, a title-2 was
  60.375 px against React Native's 61, and the sign-in banner's title measured 667 px against 676.
  A letter spacing in em keeps its pixels, as React Native works it out from the size before
  rounding. A set line height is React Native's line box: the line height put through the font
  scale on its own (`PixelUtil.toPixelFromSP`, Android 14's curve included) and rounded up
  (`CustomLineHeightSpan`), where Compose kept an sp line height in proportion to the scaled font,
  so the Profile stat labels' 18 sp line was too tall. A line box under the face's own height is
  that box on the first and last lines too, as `CustomLineHeightSpan` cuts them: Compose padded a
  shrunk first line's top and last line's bottom back to the face's, so the stat labels' 52 px box
  at a 44 px Inter measured 54. The text editor's text is set the same way.
- The Kotlin runtime's own labels (a `Button`'s, a tab's, a list row's, `GroupedSection`'s,
  `FollowButton`'s, the text editor's) are set in Bloom's sans, Inter, as on React Native; they
  were drawn in the platform's Roboto, narrower ("Create account" 324 px against 347 on the 8a).
