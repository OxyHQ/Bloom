---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: `Sparkline(…).activeIndex($index)` compiles: the binding is a Kotlin `Long?` (a Bloom `Int`), not an `Int?`, so an app's
  `@State private var hovered: Int?` bound to it no longer fails `compileReleaseKotlin` (Mention's insights line).
