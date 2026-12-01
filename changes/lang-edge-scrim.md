---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `EdgeScrim(.bottom)` / `EdgeScrim(.top)`, Bloom's `EdgeScrim` as a node: its colour solid at one
  edge and fading to nothing at the other along Bloom's smoothstep ramp, across the width it is
  given and over the height its `.frame(height:)` sets, taking no presses. It fades from the fill
  of the surface it is drawn on (`useSurfaceFill()`), or from the colour `.color(…)` names (a
  role, or a role at an opacity). It is exported from `@oxy.so/bloom-language/page-footer` (and
  the root), beside `PageFooter`, whose scrim it is.
- The DOM renderer (`/dom`) draws `EdgeScrim` as Bloom's web does, an SVG gradient over its box
  with the same 17 stops, its colour the surface's (`--bloom-surface`, else `--background`) or
  `.color`'s.
