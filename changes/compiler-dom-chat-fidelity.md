---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- A plain button on the DOM draws no material (it painted the page's colour as a disc behind its glyph: every "…" of a chat row was a dark circle).
- A message's own actions are drawn under a finger and appear under a fine pointer when the row is hovered or focused.
- A top toolbar's `.titleAppearance(.capsule)` is a hairline pill round the title's text (not round the avatar above it); the title's text is
  its own element and ends in an ellipsis.
- A `VirtualList` row sits in a block named by its item's `id` (or key), so `.scrollPosition(id:)` finds it: a chat opens on its last message, on
  the first show at once and afterwards by a smooth scroll, and a list under a floating bottom toolbar ends above it.
- A chat's incoming bubble is the card in the light scheme and the popover in the dark one; the content card's dark fill is the theme's card.
