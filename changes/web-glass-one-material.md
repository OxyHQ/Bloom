---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- Glass is one material on the web, the bottom bar's: a glass button, a `ButtonGroup`'s island, `.glass()`, `.blur()` and the floating panels
  frost what is behind them through the theme's one material rule (its blur, saturation, contrast, brightness, fill, edge light and rim),
  as the bottom bar's capsule does. A glass surface in the flow was baked into an opaque colour (`--bl-own-backdrop`), a second look that is
  gone; only a flat material (a solid, subtle or outline button, a card) is still baked. A group's buttons draw no layers of their own: one
  backdrop an island.
