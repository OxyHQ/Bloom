---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: changed
approved: "the owner, 2026-12-14: the bottom toolbar's modes (#2066): one toolbar every app shares"
---

- The DOM's bottom toolbar is one toolbar for the app that morphs between the modes the screen in front asks for
  (`.bottomToolbar(mode)`: `.tabs`, `.docked`, `.search(…)`, `.reply(…)`, `.hidden`), never mounted again: the stack's tab bar
  and a `BottomBar` the app draws itself follow the same channel (`frontToolbarMode`). Its island's width, height and corners move on
  the bar's motion while each mode's content crossfades in one cell; the companion slot beside it holds the tabs' search or FAB,
  the reply's Send (with words) or the search's close. The reply composer is a 48 pill (the reader's avatar, the actions, Expand),
  focused it rides the keyboard 12 above it and grows to 4 lines. A `Gallery` and a `BottomSheet` sized `.fullScreen` hide the
  toolbar while they are up. The room the toolbar takes is published live as `--bl-bottom-bar-inset` (0 under `.hidden`; under
  `.docked` the tabs never fold, so a reel's page is the room above them), which a paging list's pages and a composer over the tabs stand on; it replaces `--bl-bottom-bar`.
