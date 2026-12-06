---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- DOM: a row pinned under a screen's top toolbar (`.stickyIndices`, `.sticky(.top)`) holds under the toolbar in a Deck panel, a card panel, the compact pane
  and a sheet, not only in the document. `--bl-chrome-top` is now set on every screen with a toolbar (the toolbar's foot in its own scrollport: its height),
  with the document host adding the frame's gap, so one rule set serves every host: in a Deck panel the row stuck at the top of the column, behind the toolbar,
  and the toolbar never docked.
