---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A press in a floating panel (a menu, a select's list, a popover, a hover card) presses nothing it sits in: the panel is mounted in the view
  that gives its trigger its theme, which may be pressable content (a post card in its author's colours), and its clicks went on into it —
  an own post's ⋯ → "Move to lane" opened the post and the menu left with the page. Keys still reach the document (Escape, Tab).
