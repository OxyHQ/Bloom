---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `BottomBar(tabs)` with a list of tabs compiles on the web and Android (the list as it is on Android, `barTabs` on the DOM), and the web
  build imports the glyph of every `Tab(…, icon: "…")` the package writes, wherever it is written, so a bar or a stack drawn from such a list
  finds them.
- `view.overlay(other, .top)` on a view value draws on Android (`BloomOverlay`: over the view at the alignment, sized by it, taking no room),
  as on the web; it emitted a `.bloomOverlay` the runtime does not have, so apps wrote a `ZStack` on Android and `.overlay` on the web.
- Android's glass bottom bar is 12 from the window's sides, the DOM's (`horizontalInset`): it was 8, so the capsule was 8 wider than the
  web's and the FAB 4 nearer the edge.
