---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A sheet whose content is a lazy view in a `Deferred` (`.sheet(open) { Deferred { ShareSheet() } placeholder: { … } }`, the view a
  `BottomSheet`) is that BottomSheet once its chunk loads, on the web. The sheet read what its content was when it built it, the
  placeholder then, so the BottomSheet the view drew later was a template inside a plain sheet that painted nothing: Mention's share
  sheet, Insights, Add to list, Add to starter pack, the live room and community notes opened as an empty panel until the page had
  preloaded their chunks (always, under `bloom dev web`). The sheet builds its content again once the Deferred's views have loaded, in
  the same task. Android and iOS draw a Deferred as its content and were not affected.
