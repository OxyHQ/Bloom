---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `guard let x` over a `let` of the same name (a `case let` binding, as in
  `case let .search(query): guard let query, !query.isEmpty else { … }`) tests the existing `val`
  for null and relies on Kotlin's smart cast, instead of declaring a second `val x` in the same
  block that kotlinc rejects as a conflicting declaration.
