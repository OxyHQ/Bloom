---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-14: glass buttons sit on the toolbar fill'
---

- Android: a toolbar's glass buttons (Back, its actions, its icon buttons) composite over the toolbar's own fill. A bar's fill, the
  docked fill a top toolbar takes once a sticky row is held under it, and the toolbars' edges are told to the screen's glass, which
  samples the content and then them, each where it is drawn, from the first frame. The buttons read only the content under the
  toolbar, so on a filled toolbar they looked like holes through it (Mention's feed once its tabs were stuck). The web
  (`backdrop-filter`, over the toolbar's `::after` fill) and iOS (the system's glass over the navigation bar) already did.
