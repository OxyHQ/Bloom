---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the DOM renderer, an `Icon`'s padding is room around its glyph (`Icon(g).size(.sm).padding(.xs)`
  is 24 points with a 16-point glyph, as on React), never taken from the glyph, which drew at 8.
- On the DOM renderer, a pressed `Icon` (`.onPress`, or a `Menu`'s trigger) is a button assistive
  technology reads: it no longer keeps the glyph's `aria-hidden`.
