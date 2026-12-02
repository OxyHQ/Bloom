---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `.tracking` on a container (a VStack, a Button) is reported as not supported yet, instead
  of emitting a `tracking` argument the composable does not take; only Text takes it.
