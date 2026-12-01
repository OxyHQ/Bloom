---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws a menu's own options: `.menuStyle()` (both draw Bloom's dropdown, as
  Android does where the lens engine's glass menu cannot run) and the menu's `.label()` (its name),
  and its rows' `.icon()` (20, in the quiet ink), `.iconSize()`, `.iconForeground()`,
  `.destructive()` (the error's ink) and `.disabled()`. A row's `.onPress` is its own press, which
  closes the menu after it runs (it was the view's, under the row's, and never ran). The menu is
  drawn as Bloom's dropdown under a finger, 4 under its trigger at its start: a 16-round card
  panel as wide as its widest row and at least 266, 8 of padding;
  rows 44 tall, 8 across and 4 down, 10 round, 2 apart. A row's `.subtitle`, `.checked`,
  `.keepOpen` and `.shortcut`, and a menu's `.actions` and `.presented`, are reported as not drawn
  yet.
