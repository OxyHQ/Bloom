---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: changed
approved: 'The owner requested animated panel layout changes and a stable Deck mode switch across Bloom on 2026-12-15.'
---

- On the web, `.expandedPanel(.main)` gives a screen its row or a double-width Deck column until the user navigates back. The row and its neighbours resize together with each frame and respect reduced motion.
  `DeckPlaceholder(state:)` keeps the leading card in place while a deferred Deck loads.
  Lazy views receiving a color palette keep their full height, and tabs center within their strip without scrolling the entire page.
