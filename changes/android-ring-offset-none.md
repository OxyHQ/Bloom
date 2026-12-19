---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `.ring(…)` on Android as the web draws it: `.none` is no ring (it emitted a `Colors.none` the theme has not), and the offset is
  honoured (`bloomRing(…, offset =)`), passed by name so a view's `.corner(…)` never collides with it (kotlinc refused both).
- `bloom check` refuses a string among a menu `Section`'s arguments, which are its rows (the web drew it as a row, Android passed it
  as the section's selection): its heading is `.title(…)`.
