---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- A page starts without the colour engine's solving (about 47 KB, 13 KB compressed): `bloom build web` solves the app's own
  preset (`App(colorPreset:)`) into the page, and the page keeps the palette of its own colour for its next load, so the solver
  (`paint-engine/solve.ts`) is loaded only when a view names another colour, or once the first screen has settled. Nothing is
  drawn in a colour it does not have: the first frame waits for the solver when the colour the page saved needs it (with the
  catalog and the stylesheet), and a view whose colour is being solved is not shown until it is. Gemies' and Mention's first
  load is 34 KB smaller (9.5 KB compressed).
