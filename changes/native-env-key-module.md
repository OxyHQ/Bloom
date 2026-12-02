---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: an `EnvironmentKey` declared in another module is read from that module's package
  (`@Environment(\.oxyAuth)` in an app of OxyAccountUI's `oxyAuth`), instead of the reading
  view's package, where kotlinc found no such key.
