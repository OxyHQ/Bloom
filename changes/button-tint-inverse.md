---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Button(…).tint(.inverse)`: the theme's text colour as the fill and its background as the label, in the scheme in scope (a `.colorScope`
  included), on the web (`.bl-inverted`), Android (`inverted`) and iOS: one Button where an app drew two and chose one by `.when(.dark)`.
  A Button's tint is `buttonTint`, the tones and `inverse`.
