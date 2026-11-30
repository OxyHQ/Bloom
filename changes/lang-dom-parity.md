---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws GroupedSection, Switch, Button and `.glass()`/`.blur()` as Bloom's web
  components draw them. The stylesheet bakes Bloom's own paints per surface depth: the surface
  ladder and its material, baked in the flow as Bloom bakes it; the button palettes and geometry;
  and the switch's paints. Colours are in `light-dark()`, and the DOM build leaves out parts a page
  cannot reach. `bench/noreact/parity.mjs` holds a screen to the React path in Chrome, in light and
  dark. On ADR 0004's bench screen it finds no difference at ±1px and ±6 per channel.
