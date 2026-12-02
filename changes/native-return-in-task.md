---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a `return` inside a `.task`, `.onAppear` or an effect member (`if isCancelled(error) { return }`
  in its `catch`) leaves the effect, `return@LaunchedEffect`, instead of a bare `return` kotlinc
  rejects inside the composable.
