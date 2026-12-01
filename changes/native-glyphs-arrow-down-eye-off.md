---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: the glyph `.arrowDown` is in the runtime's icon set, so a falling trend's arrow
  (Mention's TrendItemRow) compiles. Before, `Icons.arrowDown` was an unresolved reference. A golden
  draws it beside `.eyeOff` (WidgetItemMenu's "Not interested"), which #1288 added.
