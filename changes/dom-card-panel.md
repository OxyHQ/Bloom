---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Card(…).pinned()`: a panel as a card, on the DOM. The page's fill, 24 round, 12 from the window's edge (`--bl-panel-fill`, `--bl-panel-radius`
  and `--bl-panel-gap`, which Gemies' shell reads too), whose frame stays put behind its content while the page scrolls over it (a sticky layer of
  the window's height with no room in the flow, and over the content a veil: the frame's own rounded shape as a hole in the page's colour, so what scrolls
  past it is cut by the curve at any scroll). `.pinned(false)` is the same
  panel as a plain box, for a bounded panel. BloomUI's `AppShell(presentation: .framed)` draws `main`, `context` and each panel of a Deck with it. A
  card on Android is its box: `.pinned()` is dropped.
- Gemies' shell pane is that same pinned panel (`card-frame.ts`): its own pair of fixed pseudo-elements for the frame is deleted, so one frame draws every shell's card.
