---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- The web's glass that bends (a glass button, a group, the bottom bar's capsule, `.glass()`, `.blur()`, a search's plate) is Liquid Glass
  UI's glass, copied from its source (MIT, NOTICE): its WebGL2 renderer and shader unchanged (`glass-engine.ts`, one shared context, each
  island drawn into a canvas inside it), its button's numbers (bevel, a 44-unit bend with 0.12 colour split, blur deepening to the rim, the
  top reflection, inner shading and ring, side-lit rim, mirrored surroundings), clear glass tinted 0.6 white or black by the page
  (`--glass-tint`, `--glass-cover`), `glassProminent` tinted with the button's fill. What lies behind is their page snapshot
  (`glass-snapshot.ts`), taken at rest and read shifted while the page scrolls under fixed glass; a toolbar's glass shares one picture.
  No shadow, no press light, no hover swell, nothing drawn at rest. Without WebGL2 the glass is solid. The SVG lens, `data-bl-lens`,
  `data-bl-scrolling`, `--glass-lens-filter` and `--glass-clear` are gone; panels keep the frost and Kyant's rim.
