---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a view's own `func` given to `.onPress` by name (`.onPress(openAbout)`) now compiles on
  a node, on a view's press modifier and on a run of text. It is called from a lambda, and an
  `async` one is launched in the view's coroutine scope; before, the emitter passed the name of a
  Kotlin local function, which kotlinc rejects. A closure-typed prop is still passed as it is.
