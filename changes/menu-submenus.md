---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A `Submenu` on the web opens beside its menu under a pointer that hovers: a panel of its own, past the menu's end edge (its start edge
  when the end has no room, `placeBeside`), its first row level with its row, growing out of the row, in the menu's glass. Resting on the
  row opens it (`HOVER_OPEN_MS`), a press and → too; a pointer heading for it across other rows keeps it (the safe triangle, `aiming`,
  `AIM_MS`). On a touch screen, or with no room on either side, its rows replace the menu's under a Back row, as before. Submenus nest;
  ← and Escape close one level and give focus back to its row, a press in the menu closes the submenu alone, a press outside closes every
  level, and a row chosen in any level closes them all. The open submenu's row keeps the highlight.
- On Android, Back, Escape and the left arrow close a menu one level at a time (a submenu back to its menu, then the menu), as the
  predictive back gesture already did.
