---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `AppShell(deck: [ShellPanel])`, a first cut of the Deck (to be replaced by the faithful `Deck` of ADR 0007's follow-up): panels side by side in a
  horizontal scroller beside the docked sidebar, each a card of its own width, the active one ringed, a slot after the last. The sidebar keeps its width.
- `Tabs` is a row that scrolls along itself when it does not fit: no bar, its ends fade where there is more (a scroll-driven mask), and the chosen tab is
  brought into view when it changes.
- A scroll region is never larger than its cell (`.bl-scroll { max-width: 100% }`): a ZStack's centred cell gave a scroller the width of its longest row.
- A sticky panel card (`Card.pinned().sticky()`) is held its gap from the window's edge, as its frame is.
