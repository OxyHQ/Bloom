---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android: the Kotlin the backend writes around an app's code (a `guard`'s else, an `if let` or a `switch` as a value, an
  `inout` argument, a route table) calls Kotlin's own `kotlin.run { … }` and `kotlin.error(…)`, so an app's function named `run`
  (Allo's `run(_ action:)`, a member that takes one closure) or `error` is never called in its place, and no app renames a
  function for Android. A golden (`scope_function_names`) holds members and top-level functions named `run`, `apply`, `also`,
  `with` and `takeIf` to kotlinc; `let` is a Bloom keyword, so no app names one.
