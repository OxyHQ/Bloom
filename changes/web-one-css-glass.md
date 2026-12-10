---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- The web's glass is one CSS material, Android's recipe with the theme's numbers (`spec.glass`, ADR 0015): a body (`::before`, the backdrop
  blurred 5 dp, saturated, its levels lifted, under a veil of the theme's background) and a rim (`::after`, the glass under it through
  vibrance), drawn by the compositor from the page's pixels on every frame. The WebGL renderer, its picture of the page and its canvases are
  gone (`glass-engine.ts`, `glass-snapshot.ts`): no glass JavaScript at rest or in a scroll, 13–15 MB less canvas on a feed. `glass(e)` takes
  no options. Panels fade by their layers and content, never by their own opacity.
- The modal backdrop, cards' elevations and the toast's edge and shadow come from tokens (`--scrim-color`, `--scrim-filter`,
  `--surface-elevation-*`, `--surface-hairline`); a dialog draws no edge or shadow of its own (glass casts none).
