---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- An environment value that is an object (an app's actions, a model) is told apart by identity.
  Before, its modifier was keyed `env:name=[object Object]`, so every object of a key was
  interned as the first one ever set, and a provider's new value read as an old one.
  `EnvironmentValue` now admits objects, so `EnvironmentKey<T>`, `useEnvironment` and
  `.environment()` take a struct without a cast. The environments derived under an object are
  dropped with it, and its identity stays out of the style caches' key.
- `Embed(children).environment(key, value)`: an environment value set on an embed, or above it in
  the tree, reaches the plain React inside it (an `EnvContext` provider, as a `view()` body gets)
  and a language root placed in it. Text traits alone still add no provider.
