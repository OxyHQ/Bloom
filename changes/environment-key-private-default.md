---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- An imported `EnvironmentKey` keeps the optional model type of its private default. On the web,
  both `session?.refresh()` and `if let session { session.refresh() }` now call the Bloom method
  when a model is present.
