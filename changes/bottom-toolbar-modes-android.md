---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: changed
approved: "the owner, 2026-12-14: the bottom toolbar's modes (#2066): one toolbar every app shares"
---

- Android: `.bottomToolbar(mode)` (`.tabs`, `.docked`, `.search(…)`, `.reply(…)`, `.hidden`). The stack owns one toolbar
  (`FloatingBottomBar`, drawn over every layer of the stack and never mounted again) and morphs it to the mode of the screen in front:
  the island's width, height and corners move together and its faces crossfade on the bar's motion (250 ms), at once under reduced
  motion. The reply composer is a 48 pill 8 in from the window's sides and 22 above the gesture area, with the reader's avatar, the
  actions and Expand; focused, it rides 12 above the keyboard; with words, Send comes in the companion slot; more lines grow it upward to
  four, with corners at 24. Back with no words puts it back at rest. Search is a focused field, and its companion is close. A screen
  pushed over the stack's base that says nothing hides the toolbar.
- Android: `LocalBottomToolbarInset`, the toolbar's live inset (folding, morphing and hiding included). A tab page's foot follows it in the
  same frame; under `.docked` the tabs never fold while the screen is in front, so a reel's page is the room above them
  and never changes size.
- Android: a full-screen presentation (`Gallery`, a `BottomSheet` sized `.fullScreen` such as the stories viewer, a video in full screen)
  hides the toolbar while it is up and gives it back as it closes. The stories viewer's window is transparent, so the app's tabs and FAB
  showed through it.
- Android: the tabs' companion slot is one: the app's FAB (`action:`), else its search (`.onSearch`). `BottomBar` is the same toolbar, its
  accessory docked above the island in every mode but `.hidden`.
