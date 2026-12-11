---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `VirtualList(…).onAwayFromTop { away in … }`: told `true` once the list's scroller has moved more than a point from its top and `false` once it is back, only when that changes (first when the list is drawn already away, at a restored place). A feed that holds its live updates while the person reads further down reads it (Mention's Deck columns, "Pause updates while reading"). The web reads the offset of the scroller the list is in (the window, a Deck's panel, a pane) on its scrolls; Android its lazy list's first item and offset. A list laid out in a scrolling screen's column on Android, a paging list and iOS say nothing yet.
