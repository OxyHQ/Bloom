---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- BloomUI: the Deck's views (`Deck`, its columns, each panel's controls and `deckPanelActions`) are a file of their own,
  `DeckView.bloom`, apart from its state and environment (`Deck.bloom`). A shell reads the state and the keys on every page; an app
  draws the views only in Deck mode and can load them behind `import lazy { Deck } from "Deck"`, so a page with no Deck never carries
  them.
