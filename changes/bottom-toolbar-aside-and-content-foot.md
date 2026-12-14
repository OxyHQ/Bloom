---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A bar that holds a full-screen route steps aside with the bottom toolbar, on the web, Android and SwiftUI: a screen's own bar
  (an app's foot bar) while a view inside it declares `.bottomToolbar(.hidden)`, and a shell's footer (`scope: "panel"`, BloomUI's
  `AppShell` footer) while the screen in front declares `.hidden` or a full-screen presentation is up. An app needs no list of
  full-screen routes for its footer. A bar never steps aside for its own screen's `.hidden`: a compose screen that declares
  `.bottomToolbar(.hidden)` beside its Publish row keeps the row, in whatever order the two are written (the DOM's and SwiftUI's
  compilers apply a chain's own modes outside its own bar). `docs/toolbar-contract.md` §10.
- `.safeAreaPadding(.bottom, .content)` keeps what lies over a full-bleed page's foot (a reel's caption and actions) clear of the
  floating tabs under `.overlay`: the device's safe area or the tabs' resting room, whichever is larger, never the live fold, and the
  page's size never changes. The web publishes the resting room (`--bl-bottom-bar-rest`, `--bl-content-foot`); SwiftUI reads it as
  `\.bloomBottomToolbarContentFoot`; Android's content safe area already counted it. On the web and SwiftUI `.content` added only the
  device's inset before.
