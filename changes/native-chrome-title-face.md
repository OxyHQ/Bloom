---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Kotlin runtime's header title is drawn as React Native's PageHeader draws it: a heading in
  `headline-medium` (16/22, 500) in Bloom's display face (BlomusModernus), which React Native's
  `Text` gives a heading on a phone, through `BloomFonts.display()` (a 500 draws the Regular cut).
  It was Inter at 400.
