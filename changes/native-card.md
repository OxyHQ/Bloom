---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `Card` as Bloom's card on Android: the surface layer's fill (the card
  colour on the page, the next surface up inside another surface) as the material, with its rim
  when it has no border; the style's defaults (`solid` raised at shadow-s, `outline` a 1 border,
  `subtle`, `plain` with no fill) and `.outline()` / `.elevation()` over them; `.radius()` (the
  card's 20 by default; `panel` and `concentric` are that on a phone); its padding inside its fill
  and border; `.clipped()` clipping the content to the corner; the content a column, or a row with
  `.axis(.horizontal)`, `.spacing()` apart. A tone other than `neutral`, the `floating` elevation, `.align`, `.justify` and
  `.cornerCurve` are reported as not drawn yet.
