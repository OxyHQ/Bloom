---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: text in Inter is drawn at its real weights. The app's `fonts/Inter.ttf` is Bloom's
  variable Inter, and the runtime now loads it once per weight (Thin to Black) at that `wght`, as
  React Native draws it. Before, it loaded only the regular face and let Android thicken it, so
  medium, semibold and bold runs were 1 to 3% narrower than on React Native, and drawn in a
  synthetic bold rather than Inter's own.
