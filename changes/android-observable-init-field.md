---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: an `@Observable` class's `var` with no value of its own, which its `init` writes (`var collapsed: Bool`), is
  snapshot state from that first write (`BloomInitState`), where the Kotlin backend reported it.
