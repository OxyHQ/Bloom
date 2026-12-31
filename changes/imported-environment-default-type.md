---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- An imported `EnvironmentKey` keeps the type of a private default built with an initializer.
  On the web, views reading its computed properties now call their getters without requiring
  a type annotation on `@Environment`.
