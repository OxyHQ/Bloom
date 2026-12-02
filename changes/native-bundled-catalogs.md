---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An Android build from `bloom-native --android-project` carries the package's string catalogs
  (`Resources/Localizable/<locale>.json`) in its assets and registers them before the first frame,
  as `bloom build` registers them on TypeScript: `String(localized: "profile.joined")` without a
  `defaultValue` drew the key on Kotlin, and now draws "Joined".
