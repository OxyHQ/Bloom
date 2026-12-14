---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
existing: changed
approved: "the owner, 2026-12-14: a pushed screen keeps the tabs and the bar says Bloom's words in the reader's language, in every app (one bottom toolbar)"
---

- The web and Android: a screen pushed over a tab's page that declares no bottom toolbar mode keeps the tabs (`.tabs`), as a post's
  detail or a profile keeps the tab bar on Instagram and X; it was `.hidden`. A full-screen or immersive route now says so itself:
  `.bottomToolbar(.hidden)` (a camera, a composer, a story's viewer); a reel declares
  `.docked`. A screen's own bar
  (`.bottomToolbar(view)`) still takes the tabs' place, a sheet of the stack and a full-screen presentation still hide the toolbar
  (on the web too, where a `sheets:` route is a screen of the stack), and SwiftUI already kept the tabs. Apps (Mention, Gemies) declare
  `.bottomToolbar(.hidden)` on their immersive routes. `docs/toolbar-contract.md` §10.
- The web and Android: the bottom toolbar's own words (Close, Send, Expand, and its search's name when the app gives none) are Bloom's
  (`bloom.close`, `bloom.send`, `bloom.expand`, `bloom.search`), read from the app's catalogs in the reader's language as
  `String.common` reads them, English where no catalog has them; they were English literals.
