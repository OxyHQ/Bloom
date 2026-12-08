---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The rest of Bloom's colour recipe is in the language, on the DOM and Android: `.secondarySeed("#rrggbb")` and `.tertiarySeed("#rrggbb")` pin an accent
  family to a brand colour (a blue brand with a yellow secondary), `.colorVariant(.expressive)` picks the engine's scheme variant (`vivid`, `vibrant`,
  `expressive`, `tonalSpot`, `neutral`, `monochrome`) and `.contrast(0.5)` its contrast level (-1 to 1). They tune the view's `.colorPreset` or
  `.seed` (a preset that is tuned is its seed's recipe), or, on a view that names neither, the colour in scope, and a screen's claim carries them to
  its panel and the shell like the colour itself. iOS does not draw `.colorPreset`, `.seed` or these yet (see ADR 0011).
