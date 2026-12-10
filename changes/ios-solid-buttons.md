---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On iOS a `solid`, `subtle` or `outline` Button is the solid material, as on Android and the web (ADR 0015): `solid` the tone's colour
  (a neutral one the card), `subtle` the tone's subtle colour (a neutral one the muted fill), `outline` no fill and the theme's border.
  Only `glass` and `glassProminent` are glass; they were all tinted glass.
