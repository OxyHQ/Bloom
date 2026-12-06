---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `App(colorPreset: .blue)`: the app's own colour in `Package.bloom`, where the page and the launch screen can paint it before the app runs. The web page paints it on a browser's first
  visit before any script (its background and text in each scheme, in the same format the runtime saves for later visits, which win), the page's `theme-color` and the manifest's
  colours are the preset's (`themeColor:` still wins), and the Android splash is its page background, with night resources for the dark scheme (`splash:` wins). The token or the name
  (`.forestFire`, `"forest-fire"`); anything else is a diagnostic. The runtime's own `theme-color` replaces the manifest's once the app has a colour of its own.
