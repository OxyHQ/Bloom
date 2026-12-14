---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: changed
approved: "the owner, 2026-12-14: the bottom toolbar's modes (#2066): one toolbar every app shares"
---

- iOS: the bottom toolbar's modes ([toolbar contract](../docs/toolbar-contract.md) §10). `.bottomToolbar(mode)` asks the stack's one
  toolbar for `.tabs`, `.docked`, `.search(…)`, `.reply(…)` or `.hidden` (`.bloomBottomToolbar`), and the toolbar morphs its one
  island between them: width, height and corners on the bar's motion (250 ms, at once under Reduce Motion), the content
  crossfading, on iOS 26 the system's glass morph (`GlassEffectContainer`, `glassEffectID`) and matched geometry before. One
  companion button beside the island: search or the FAB beside the tabs (`NavigationStack(action:)`), × in search, Send in a reply
  while there are words. The reply is Threads' pill (48 high, 8 in, 22 up, the avatar at rest, its actions and Expand; focused it
  rides 12 above the keyboard over a page that does not reflow; up to 4 lines with corners of 24). The page ends where the toolbar
  starts and follows its fold (under `.docked` the tabs never fold, so a reel's page keeps the room above them), and `\.bloomBottomToolbarInset` gives the live room.
  A full-screen cover, `Gallery`, a full-screen `BottomSheet` and a video in full screen hide the toolbar while they are up.
