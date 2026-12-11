---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- BloomUI's `SettingsDialog` draws its pages on the web again. Since each pane got Bloom's TopToolbar, the screen the toolbar makes stood in the
  panel's row at its toolbar's height only: the page's scroll was 0 high, so every page was an empty pane under its title (Mention's settings,
  beside the rail and in the compact dialog), and the pane was as wide as its longest line, its close past the panel's edge. The pane's screen
  takes the panel's height and the row's room left. `ui/checks/settings-dialog.mjs` (the shell browser checks) opens the dialog at 1280 and
  390 and holds a page's content, its close and a page opened from a page in sight, and a long page scrolling inside the pane.
