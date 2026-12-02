---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- `Button.linkTone(.primary | .secondary | .text)` on Kotlin: a plain button drawn as a link, as
  Bloom's `resolveLinkButtonPalette` paints it. Its label takes the primary colour, the secondary
  text or the text colour, with no fill, and a pressed text link turns to the secondary text.
  It needs `.style(.plain)`, and a `.tint(…)` beside it wins, as on React Native. Like on React
  Native, it is never underlined on a phone. The emitter used to write `Tokens.secondary`, which
  kotlinc rejected; it now writes `LinkTone`. The new golden is `button_link_tone`.
