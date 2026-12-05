---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- `Sparkline(…).foreground(color)` is the line's own colour on every renderer, over the tone `.tint(tone)`
  names: React (`color`), the DOM (`color`, inline, so it wins whatever the order of the chain) and Kotlin (a
  `foreground` parameter). Only the DOM and React drew a sparkline in a colour of its own before; Kotlin emitted an
  argument the runtime did not have.
