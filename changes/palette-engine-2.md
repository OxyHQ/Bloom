---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A palette that travels (`colorPalette`, `.colorPalette(_:)`, the app's baked preset, the page's kept colour) carries only what a page
  reads: each scheme's scope variables in the engine's order (`PALETTE_VARS`, names not sent, opaque colours as `#rrggbb`) and the two
  theme colours no variable holds; the theme is read back from the variables by the mapping every builder now shares
  (`theme/token-colors.ts`), byte for byte `buildTheme`'s and `buildThemeFromSeed`'s. About 1.8 KB a palette instead of 10.9 KB.
  `PALETTE_ENGINE` is `'2'`: a server solves its saved colours again when it next reads them, and a page solves a palette of engine `'1'`
  itself.
