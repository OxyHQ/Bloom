---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- On the web, changing tabs or clearing a badge keeps the toolbar's icons
  and profile photo in place. A tab list is read once per update. Renaming
  or resizing an avatar keeps the same decoded picture.
- Changing sections reopens a folded panel bar and restores the reading
  position of a shared web viewport without scrolling a covered tab.
- Closing panel search returns keyboard focus to the tab that opened it,
  including in bars with a compose button in place of a search button.
