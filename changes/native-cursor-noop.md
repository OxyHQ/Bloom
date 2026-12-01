---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `.cursor(…)` now draws nothing on any view, as on React Native for Android. Before, it
  was passed as a `cursor = Tokens.pointer` argument that no composable takes, so kotlinc refused
  the file (Mention's RightBarFooter).
