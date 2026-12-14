---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `.bottomToolbar(.docked)` in place of `.overlay` (never released), on the web, Android and SwiftUI: the tabs as in `.tabs`, on the
  bar's glass, that never fold while the screen is in front, and the page is exactly the room above the resting bar, so a reel's video
  stands above the bar, never under it, and its page never changes size as it scrolls (Instagram's Reels, not opaque). `.overlay`, its
  full-bleed page and its resting-room machinery (`--bl-bottom-bar-rest`, `\.bloomBottomToolbarContentFoot`, Android's `overlayRest`)
  are gone. `docs/toolbar-contract.md` §10.
- `.stepsAsideForFullScreen()`: a shell's own layer over the page steps aside with the bottom toolbar while the screen in front
  declares `.hidden` or a full-screen presentation is up, on the web, Android and SwiftUI. BloomUI's `AppShell` corner ("Scan to get the
  app") takes it, so an app keeps no list of full-screen routes for it.
