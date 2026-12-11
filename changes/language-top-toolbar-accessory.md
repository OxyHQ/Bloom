---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.accessory` on a `TopToolbar` takes views (`.accessory { Tabs($tab) { … } }`), as `.toolbar` does, and the DOM and Kotlin backends
  lower it (it was B0960 on the web and unsupported on Android).
