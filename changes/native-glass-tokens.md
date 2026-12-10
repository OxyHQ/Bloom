---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- Android's and iOS's glass and scrim read `spec.glass` (ADR 0015), the numbers the web's `--glass-*` and `--scrim-*` are written from:
  `runtime/web/scripts/dom/generate.ts` writes `GlassTokens.generated.kt` (the recipes, veils, rim and ring, blur, scrim) and
  `GlassTokens.generated.swift`, checked by `--check`. On Android a glass is veiled in the theme's background (20 % light, 12 % dark; a
  tinted glass in its colour at 72 %) instead of white, the ring and the rim's side light are the tokens', and the scrim is one colour at 73 %
  over the window blurred 27.4 dp (the CSS 16 px), with no separate black dim (`bloomBackdrop(progress)`). On iOS the glass is never clear
  (regular, veiled the same way) and `BloomBackdrop` is the same scrim, with no `dim`.
