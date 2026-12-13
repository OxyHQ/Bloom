---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom check` refuses an icon made by hand: `SVGIcon("M…")` on an icon's grid (no view box, or a square one of 16, 20, 24, 48 or
  960 units) is B0530, and an `.svg` under the package's `assets/` on an icon's grid or in an `icons` folder is B0531. Both point to
  `Icon(.name)` and to adding the missing mark to Bloom's set. The checker resolves `Icon(.name)` from the set's own table
  (`icons::NAMES`), and a tab's selected glyph and an active action's are the glyph's `Fill` form.
