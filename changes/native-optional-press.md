---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `.onPress(cond ? none : { … })` compiles. It is a press only when one is given, as a
  React Native host without `onPress`. A closure in a ternary's branch is a lambda, not the
  branch's block. The `.barChartBox` glyph (a post's insights action) is in the Kotlin glyph set.
