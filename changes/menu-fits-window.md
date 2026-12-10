---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A menu always fits the window: when a submenu's rows take its place on a touch screen (and when they give it back) it is placed again by
  the rules it opened by (`Floating.refit`), going there on the morph's curve: up from its trigger's bottom when it no longer fits below,
  else clamped 8 px inside the window, its rows scrolling. Before, an own post's ⋯ near the screen's foot showed "Move to lane" in a panel
  that ran off the window. Android decides the same (`glassMenuOpensAbove`, `glassMenuTop`) when it opens and when a level changes.
