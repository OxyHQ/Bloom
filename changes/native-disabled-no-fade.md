---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `.disabled(…)` on a view no longer fades it. As on React Native, where a view's
  `.disabled` is its press host's `disabled`, it takes no input and says disabled. A button draws
  its own disabled state (the palette's disabled fill under the tertiary text, at full opacity).
  The controls whose disabled look on React Native is the fade to 0.5 keep it: a switch, a tab, a
  grouped section's row that has a press, a menu row and an action bar's action.
