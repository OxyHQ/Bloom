---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: changed
approved: "the owner, 2026-12-14: the app's bars step aside with the one bottom toolbar and the page's foot is never padded twice, in every app"
---

- A bar that holds a full-screen route steps aside with the bottom toolbar, on the web, Android and SwiftUI: a screen's own bar
  (an app's foot bar) while a view inside it declares `.bottomToolbar(.hidden)`, and a shell's footer (`scope: "panel"`, BloomUI's
  `AppShell` footer) while the screen in front declares `.hidden` or a full-screen presentation is up. An app needs no list of
  full-screen routes for its footer. A bar never steps aside for its own screen's `.hidden`: a compose screen that declares
  `.bottomToolbar(.hidden)` beside its Publish row keeps the row, in whatever order the two are written (the DOM's and SwiftUI's
  compilers apply a chain's own modes outside its own bar). `docs/toolbar-contract.md` §10.
- `.safeAreaPadding(.bottom, .content)` adds nothing at the page's foot while the app's bottom toolbar holds it (`.tabs`, `.docked`, a
  field: the page already ends at the bar's top edge, over the device's safe area), so a reel's caption is never padded twice; while
  the toolbar holds none (`.hidden`, a screen's own bar in the tabs' place) it is the device's inset, as before. The web reads it from
  `--bl-content-foot` (0 while the bar takes room), SwiftUI from `\.bloomBottomToolbarHoldsFoot`; Android's content safe area is the
  larger of the device's and the toolbar's room, under which its page runs.
