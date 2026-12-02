---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a `Text` breaks its lines as React Native's Text does on Android: the high-quality
  strategy (`textBreakStrategy` "highQuality"), the platform's strictness and word break, and no
  hyphenation. Compose's greedy default fit one word more on a line than React Native in the same
  box.
