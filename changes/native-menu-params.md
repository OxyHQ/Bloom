---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Kotlin backend: a menu's `.label(…)` names it (the trigger's accessibility name; the runtime's
  `Menu` takes its trigger as `trigger`), a menu row's `.subtitle(…)` is the row's own (it was taken
  for the screen's chrome and reported), and a row's `.shortcut(…)` and a menu's `.actions { }` are
  reported as not drawn yet instead of reaching kotlinc as parameters `Menu` and `Item` do not have.
