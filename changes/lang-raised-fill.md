---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- **`raisedFill`, a colour role for the level above the surface a view sits on**, as Bloom's Card
  fills itself there (`resolveSurfaceLayer`): the page's card on the page itself, else
  `surfaceFillOn` the surface's fill (the theme's text over it at 7% light, 10% dark). A link card
  in a post on a screen panel takes it (`.background(.raisedFill)`).
  - React: the leaf that paints it reads the surface (`OnSurface`), as `surfaceFill`'s does; no
    other leaf reads it.
  - DOM: `var(--bloom-surface-raised, var(--card))`. A container that publishes `--bloom-surface`
    publishes the level above it beside it; unpublished, it is the page's card. `surfaceFill` is now
    `var(--bloom-surface, var(--background))` there too (it was `currentColor`).
  - Kotlin: `Colors.raisedFill`, `surfaceFillOn` the backing an island's host hands it, else the
    page's card. `surfaceFillOn` is no longer internal.
  - A gradient refuses it, as it refuses `.surfaceFill` (B0502).
