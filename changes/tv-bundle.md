---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The TV bundle ([TV](docs/tv.mdx) §1): `app.tv` (`"tv": { "banner": "assets/tv-banner.png" }`, `TV(banner:)`) and
  `bloom build android --tv` (and `run android --tv`) build the app for Android TV and Google TV from the same sources, in
  `.bloom/native/android-tv`. Of a file's platform alternatives the TV bundle compiles `X.tv.bloom` first, then `X.android.bloom`,
  `X.native.bloom` and `X.bloom`; a `.tv.bloom` file enters no other build. Its manifest is a TV launcher's (`LEANBACK_LAUNCHER`, the
  320 × 180 banner, Leanback required, no touch screen or GPS required), its `versionCode` is `build:` plus 1 000 000 000 (one package
  on Play's phone and TV tracks), and its activity draws the TV host: the overscan (`spec.tv.overscan`, 5 % of each side) as the
  window's safe area, the dark scheme unless the app sets one, and the page's colour to the screen's edges.
- `Viewport.shared.tv`: the app runs on a TV (Android's UI mode; on the web a screen with no pointer), for a shared view that chooses
  a TV structure.
