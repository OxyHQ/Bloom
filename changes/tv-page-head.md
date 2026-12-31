---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: a TV page that starts on a hero button scrolled its head (the app mark, the hero title) off screen'
---

- On a TV (Android), a page's vertical scroll keeps its start while the D-pad's focus is on a view the page shows whole there: an app
  starting on a hero's Play (Mention's Home) no longer scrolls its mark and the hero's title off the top to put Play at the pivot, and
  coming back up to the first screen brings the page back to its start. Past the first screen the focused row sits at the pivot, a
  third from the top, as before (`PageHeadPivot` in `Focus.kt`).
