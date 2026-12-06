---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The `page` colour (`.screenBackground(.page)`): the fill a screen is painted on, the theme's background in the light scheme and its card in the dark one (Bloom's first surface
  over the page; the `gemies` preset's dark page is `#203b19`, where its `background` is `#001200`). One rule for every app, as the original React app painted it. Android's `Colors.page`
  was already this rule (now `bloomPageFill()`, the member `page` of `Colors`); the DOM makes `--bloom-page` from the two in each colour scope and scheme, and `surfaceFill` falls back to it
  where no container published a fill, as it does on Android.
