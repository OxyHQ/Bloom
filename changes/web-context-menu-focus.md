---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- On the web, `ContextMenu` keeps its positioning point out of the tab order.
  Shift+F10 and the menu key open the actions from the focused row. Escape
  restores focus to that row, including inside a scrolled panel.
