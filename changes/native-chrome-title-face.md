---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Kotlin runtime's header title is drawn as React Native's PageHeader draws it: a heading in
  `headline-medium` (16/22, 500) in Bloom's display face (BlomusModernus), which React Native's
  `Text` gives a heading on a phone. It was Inter at 400. `BloomFonts.display()` is the face: its
  Regular cut up to 500 and its Bold cut above, from the app's assets
  (`fonts/BlomusModernus-Regular.ttf`, `-Bold.ttf`), and the text face where the app has none.
