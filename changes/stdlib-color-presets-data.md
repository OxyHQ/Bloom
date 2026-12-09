---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `ColorPresets.bloom`'s lists (`colorPresets()`, `handleColorPresets()`, `premiumColorPresets()`, `namedColorPreset(_:)`) read the preset registry from `@oxy.so/bloom/color-presets`, the data alone: through `@oxy.so/bloom/theme` a module that only named a preset loaded the theme's React Native provider, and an app's `bloom test` under Bun failed before its first test.
