---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android TV: Back walks back before it leaves, a TV app's chain ([TV](docs/tv.mdx) §2): in a row (`ScrollArea` along `.horizontal`),
  from a card past its first, the focus goes to the row's first card and the row back to its start; anywhere else the focus moves one
  step towards the screen's leading edge (from a row's first card into `TVShell`'s rail, which opens); with nowhere left to go the TV
  host asks "Exit <app>?" with Keep watching (focused) and Exit.
- Android TV: a section of a page the scroll's top or bottom edge cuts (a shelf: its title and its cards) is dimmed to
  `spec.tv.partlyShown` (60 %) until it shows whole or holds the focus.
- BloomUI: `MediaCard(preview:)` plays the preview (a video, muted) in the picture's place once a TV's focus has rested on the card for
  `MEDIA_CARD_PREVIEW_DELAY` (870 ms); on a TV the remote's Centre held opens the card as a press does.
- BloomUI: `TVShell`'s rail is 66 points wide closed (`TV_RAIL_BAR`; `TV_RAIL_INSET` is gone, the rail's content set in by the scale's
  `sm`), opens and closes on the `slide` motion (200 ms), and the page under the open drawer is nearly hidden (a 90 % scrim).
