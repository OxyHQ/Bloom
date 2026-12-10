---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- Glass on the web is the references' clear lens, not a frosted pane (ADR 0014, `docs/glass-material.md`): a glass button, a group, the
  bottom bar's capsule, `.glass()`, `.blur()` and a search's plate bend what is behind them at their rim (Kyant's AndroidLiquidGlass lens,
  ported to an SVG displacement map baked once per island size, with a little dispersion), over a backdrop made vivid and blurred 1 px,
  under a light tint (`--glass-clear` of the surface's fill); every glass has Kyant's rim (two device pixels of added light lit at 45°, a
  nine-slice per corner radius). The island draws its own backdrop: the layer inside it read nothing on Chromium, so the old glass never
  frosted there. Safari, Firefox, menus, sheets and dialogs frost (`--glass-filter`) under the same rim. No shadow and no sweep on any
  glass. Tokens: `--glass-lens-filter` and `--glass-clear` are new; `--glass-filter-moving`, `--glass-rim`, `--glass-rim-width`,
  `--glass-rim-light` and `--glass-shadow` are gone.
