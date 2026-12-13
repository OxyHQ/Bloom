---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Android TV: a row keeps its focused card where it is until it would leave the row, then shows it at the edge (the least scroll); a
  page's column keeps the row at the pivot. The focused scale is 1.05.
- Android TV: the window's first focus waits for the app's start (a `.defaultFocus()` that starts every section) or the first key, so
  no section remembers a place the person never chose.
- BloomUI: `TVShell`'s rail opens over the page as a drawer (the page dimmed and left where it is) with an optional `footer`, its rows
  sized to their glyph and name; the page's section starts past the closed rail.
