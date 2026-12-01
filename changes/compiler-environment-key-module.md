---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `@Environment(\.feedMode)` reads an `EnvironmentKey` that another file of the module declares.
  It was B0202 ("no environment value `\.feedMode` in scope"), because the key path's name was
  never imported. The key's value type now crosses the import too, so `mode == .api` resolves the
  enum without naming it.
