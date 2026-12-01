---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- **A view's own colours on Kotlin.** `.colorPreset(…)` and `.seed(…)` draw the view with that
  preset's palette, or the colour engine's roles from the seed over it, through the runtime's
  `BloomColorScope` (React Native's `BloomColorScope`, which Bloom `Screen` applies). On a screen of
  the native host the scope holds its chrome too, so a profile's colour reaches its header and
  the surface behind it. A seed that is no `#rrggbb`/`#rgb`, or an unknown preset, keeps the theme
  in scope; seed palettes are cached, 128 at most.
