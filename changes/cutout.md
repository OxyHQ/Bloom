---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.cutout(diameter:x:y:over:scale:dx:dy:)` on any view, on the DOM and Android: a circle cut out of the view, its background included, so what is behind it shows through: a real gap round an avatar, never a ring painted in a fill. Its place is declared (its centre from the top leading corner, the view's centre without one), never measured, and with `over:` it follows a `.scrollLinked` view about its centre. The DOM masks the view (`.bl-cutout`, a radial `mask-image` over custom properties, a scroll-driven animation for `over`); Compose draws the view in its own offscreen layer and clears the circle (`bloomCutout`, `BlendMode.Clear`).
- `CoverHeader(cutout: CoverCutout(diameter:leading:collapse:scale:drop:))`: the avatar at the start of the content's first row cut out of the band with its gap, following the avatar's collapse as the page scrolls.
- `UserHoverCard`'s banner is cut round the avatar (`.bl-cutout`, 70 across on the band's foot): the 3 gap shows the card, not a ring painted in its fill.
