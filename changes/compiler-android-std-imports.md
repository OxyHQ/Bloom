---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom build android` links every standard-library module the app imports (`KeyValueStore` of
  `Storage`, `Pasteboard`, `Data`, …) and what those need, not only JSON and HTTP: an app that read
  `KeyValueStore` compiled in `.bloom` and failed in Gradle with an unresolved reference.
