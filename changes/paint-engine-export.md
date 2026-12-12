---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `@oxy.so/bloom-language/paint-engine`: the colour engine's solving, for a server that solves a saved colour's palette once, where
  it is saved: `colorPalette(color)` (a preset's name or a hex colour) and `recipePalette(recipe)` answer the palette `.colorPalette(_:)`
  draws, byte for byte the theme and variables the page would solve; `PALETTE_ENGINE` names the engine, and `buildTheme`,
  `buildScopeVars`, `buildThemeFromSeed`, `buildSeedScopeVars` and the presets are there too.
