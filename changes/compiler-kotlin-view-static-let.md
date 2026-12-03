---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- Kotlin: a view's `static let` is built once, as its top-level constant (`Card__fallback`); the
  composable names it, where it used to rebuild the value on every recomposition (an
  `Illustration`'s whole drawing tree, each frame it recomposed).
