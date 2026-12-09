---
package: '@oxy.so/bloom-language'
bump: patch
section: Added
---

- BloomUI's Deck draws on Android (`Deck.kt`), as the DOM's `deck.ts`: `DeckRow` (the panels `gap` apart and from the edge,
  scrolling across when wider than the window, `.revealPanel(id, key)` once per key), `DeckPanel` (`.panelWidth` within
  `.resizeRange`, `.panelGrow` sharing the room left up to the widest), `DeckPart` (the clipped card, by `.partWeight`),
  `DeckSeparator` and `DeckPartSeparator` (a drag hands back `onResize` and `onResizePair`), `DeckHandle` (a drag lands the
  panel in the nearest slot; assistive technology moves it one place or to an end) and `DeckAdd`.
