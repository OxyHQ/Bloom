---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android, `.textAlign`'s type written as a value's (`-> TextAlign`) and its tokens as values are the runtime's `TextAlignment`: a story
  overlay's caption alignment (`storyOverlayAlignment`) failed the Android build.
