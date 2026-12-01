---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- **The launcher icon.** Package.bloom's `app: App(…)` sets it, and every Android build writes it
  from the same list: React Native's (`bloom build android`), the native host's
  (`bloom-native --android-project`, which had no icon at all) and a store release.
  - `adaptiveIcon: AdaptiveIcon(foreground:background:monochrome:)` is Android's adaptive icon,
    as Expo's `android.adaptiveIcon` writes it. The background may be a colour, and the
    monochrome layer is the themed icon.
  - `icon:` may also name an icon pack's directory, whose `android/res/` mipmaps are copied as
    they are.
  - Bloom scales each PNG to its density's size: 48dp icons and 108dp layers, from mdpi to
    xxxhdpi.
  - The manifest names `@mipmap/ic_launcher` and `@mipmap/ic_launcher_round`.
  - `bloom init --adopt` reads `android.adaptiveIcon`.
- **The native host's project** takes the app's name under the icon (`displayName:`, instead of
  `<Name> Compose`), its `versionCode` (`build:`) and its `versionName` (`version:`) from the
  same `App(…)`.
