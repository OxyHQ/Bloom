---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- iOS draws the colour modifiers. `.colorPreset`, `.seed`, `.secondarySeed`, `.tertiarySeed`, `.colorVariant`, `.contrast` and `.colorScope` were emitted as `.bloomColorPreset(…)` and the
  rest, calls BloomUI did not have (the generated Swift did not compile). The Swift backend now writes them as one `.bloomColorScope(preset:seed:secondarySeed:tertiarySeed:variant:contrast:scheme:)`
  whatever order they are written in, and BloomUI's `bloomColorScope` is the scope: the recipe in scope (`BloomRecipe`, published by `BloomThemeProvider` too) tuned by what the view says,
  solved by the engine (`BloomTheme.fromSeed` with the variant, the contrast and the accents; a tuned preset is its seed's recipe, as on the DOM and Android), and the scheme in the environment.
  `Appearance` is in BloomUI as well. Covered by the Swift emitter golden `color_recipe` and `ColorScopeTests`; not run on Xcode (CI's `simulator` job is the check).
