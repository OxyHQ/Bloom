---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `.environment(key, value)` and `.environment(\.key, value)` of an app's
  `EnvironmentKey`: the view is wrapped in `CompositionLocalProvider(key.local provides value)`, and
  `@Environment(\.key)` inside reads `key.current`. It was written as an `environment =` argument the runtime
  does not have. Held by the `environment_key` golden (compiled with kotlinc).
