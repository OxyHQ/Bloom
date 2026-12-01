---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin/Compose: `String(localized: "key", count:, args:, defaultValue:)` compiles. It is the
  standard library's lookup, as the TypeScript backend lowers it; an `Int` count widens to the
  `Double` it takes. Every Mention string is written this way.
- Kotlin/Compose: a function or a view's member returning `View?` draws its view where it is
  called, as `-> View` already did: `return none` draws nothing, and `return v` draws `v`. A
  `c ? Text(…) : none` (or `: Text(…)`) draws its branch.
