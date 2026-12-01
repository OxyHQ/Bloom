---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: the glyphs `.arrowDown` and `.eyeOff` are in the runtime's icon set, so a falling
  trend's arrow (Mention's TrendItemRow) and a menu's "Not interested" (WidgetItemMenu) compile.
  Before, `Icons.arrowDown` and `Icons.eyeOff` were unresolved references.
