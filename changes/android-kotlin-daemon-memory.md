---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The generated Android project gives the Kotlin daemon its own heap and a deep thread stack
  (`kotlin.daemon.jvmargs=-Xmx6g -Xss8m`, Gradle's `-Xmx4g`): a whole app (Mention) no longer dies in
  kotlinc with `GC overhead limit exceeded` (it inherited Gradle's 3 GB) or a `StackOverflowError` in
  Compose's applier inference (Linux's 1 MB default stack) on CI.
