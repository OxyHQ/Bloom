---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Card(…).pinned()`: a panel as a card, on the DOM. The page's fill, 24 round, 12 from the window's edge (`--bl-panel-fill`, `--bl-panel-radius`
  and `--bl-panel-gap`, which Gemies' shell reads too), whose frame stays put behind its content while the page scrolls over it (a sticky layer of
  the window's height with no room in the flow, and a strip of the page's colour over what the content does in the gap). `.pinned(false)` is the same
  panel as a plain box, for a bounded panel. BloomUI's `AppShell(presentation: .framed)` draws `main`, `context` and each panel of a Deck with it. A
  card on Android is its box: `.pinned()` is dropped.
