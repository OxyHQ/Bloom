---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `@Environment(\.locale)` in a file that doesn't import `Localization`: `locale.identifier` is a
  `String`, so the Kotlin backend calls `isEmpty()` on it (it read `isEmpty` as a property, which
  doesn't compile).
