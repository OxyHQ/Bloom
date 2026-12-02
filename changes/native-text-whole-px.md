---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Text on Kotlin is set at React Native's size, a whole number of pixels with the font's size
  rounded up, as `TextAttributeProps.setFontSize` does after the system font scale. Compose drew
  the exact size, a fraction of a pixel smaller. At font scale 1.15 on the Pixel 8a, a title-2 was
  60.375 px against React Native's 61, and the sign-in banner's title measured 667 px against 676.
  A letter spacing or a line height in em (`.leading(.snug)`) keeps its pixels, as React Native
  works both out from the size before rounding.
