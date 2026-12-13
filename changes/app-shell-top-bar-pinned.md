---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- BloomUI's `AppShell(topBar:)` from `md`: the toolbar heads a column as tall as the window and the shell is bounded in the room under it, so
  the toolbar never scrolls away, the sidebar (and the rail between `md` and `lg`) fills that room and ends at the window's foot (it ran past
  it by the toolbar's height), and each panel scrolls its own screen while the page does not. Pure flow: nothing sticky, measured or stacked.
  Below `md` it is not drawn and the page is the document, as before. A browser check (`ui/checks/shell-topbar.mjs`) holds it at 1280, 900
  and 390.
