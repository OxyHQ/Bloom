---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `SuggestionStack(cards, { greeting, subtitle, onSelect, onReadingChange })`: Bloom's welcome deck as a language node. On
  Android it unfolds with the page's scroll, snaps, opens on a press of its cover and hides the covered cards from touch
  and accessibility; the DOM does not draw it yet.
