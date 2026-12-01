---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: an enum case named by a Kotlin modifier or soft keyword (`external`, `contract`, `data`,
  `value`, `open`…) now compiles. Its entry is declared backticked, and uses (`Mode.external`)
  stay as written. Before this, kotlinc read the entry as a modifier and the whole enum class
  failed to parse. Mention's shared job enums had two such cases.
