---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `ToolbarActions` measures a command's width from any of its glyph buttons, so a toolbar with no command always in More folds too (it
  folded only once More was shown), and announces a command as pressed, or checks its row in More, only when it is a toggle (`selected`).
